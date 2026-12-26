import { defaults, validSettings, type ModelSettings } from "../providers/models.ts";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Provider } from "../providers/policy.ts";
import type { Permission } from "./permissions.ts";
import { transaction } from "./database.ts";
import { OfficeError } from "./error.ts";
import { recommendationOf } from "./recommend.ts";

export { OfficeError };

export type AgentStatus = "active" | "disabled" | "archived";

export interface Department {
  id: string;
  name: string;
  status: "active" | "archived";
}

export interface AgentFields {
  name: string;
  departmentId: string;
  expertise: string;
  instruction: string;
  provider: Provider;
  inference?: ModelSettings;
}

export interface AgentVersion extends AgentFields {
  inference: ModelSettings;
  version: number;
  permissions: Permission[];
  createdAt: string;
}

export interface Agent extends AgentVersion {
  id: string;
  status: AgentStatus;
}

export type AgentChanges = Partial<AgentFields> & { permissions?: Permission[] };

type Row = Record<string, unknown>;

const versionColumns = `v.version, v.name, v.department_id AS departmentId, v.expertise, v.instruction, v.provider, v.inference,
  v.permissions, v.created_at AS createdAt`;
const agentQuery = `SELECT a.id, a.status, ${versionColumns} FROM agents a
  JOIN agent_versions v ON v.agent_id = a.id AND v.version = a.current_version`;

const withPermissions = <T>(row: Row) => ({ ...row,
  inference: row.inference ? JSON.parse(String(row.inference)) : defaults(row.provider as Provider),
  permissions: JSON.parse(String(row.permissions)) }) as T;
const sameName = (a: string, b: string) => a.toLocaleLowerCase("tr") === b.toLocaleLowerCase("tr");

function clean(value: string, label: string): string {
  const text = value.trim();
  if (!text) throw new OfficeError(400, `${label} boş olamaz.`);
  return text;
}

export function createOffice(db: DatabaseSync) {
  const now = () => new Date().toISOString();

  const listDepartments = () =>
    db.prepare("SELECT id, name, status FROM departments ORDER BY position").all() as unknown as Department[];

  const getDepartment = (id: string): Department => {
    const found = listDepartments().find((item) => item.id === id);
    if (!found) throw new OfficeError(404, "Departman bulunamadı.");
    return found;
  };

  const listAgents = () => db.prepare(`${agentQuery} ORDER BY a.position`).all().map((row) => withPermissions<Agent>(row));

  const getAgent = (id: string): Agent => {
    const row = db.prepare(`${agentQuery} WHERE a.id = ?`).get(id);
    if (!row) throw new OfficeError(404, "Ajan bulunamadı.");
    return withPermissions<Agent>(row);
  };

  const listVersions = (id: string) =>
    db
      .prepare(`SELECT ${versionColumns} FROM agent_versions v WHERE v.agent_id = ? ORDER BY v.version DESC`)
      .all(id)
      .map((row) => withPermissions<AgentVersion>(row));

  function requireActiveDepartment(id: string) {
    if (getDepartment(id).status !== "active") throw new OfficeError(409, "Arşivdeki departmana ajan atanamaz.");
  }

  function requireFreeAgentName(name: string, exceptId?: string) {
    if (listAgents().some((item) => item.id !== exceptId && item.status !== "archived" && sameName(item.name, name))) {
      throw new OfficeError(409, "Bu adla kayıtlı bir ajan var.");
    }
  }

  function requireFreeDepartmentName(name: string, exceptId?: string) {
    if (listDepartments().some((item) => item.id !== exceptId && item.status === "active" && sameName(item.name, name))) {
      throw new OfficeError(409, "Bu adla kayıtlı bir departman var.");
    }
  }

  function addVersion(id: string, version: number, fields: AgentFields, allowed: Permission[]) {
    const inference = fields.inference ?? defaults(fields.provider);
    if (!validSettings(fields.provider, inference)) throw new OfficeError(400, "Model veya efor seçilen sağlayıcıyla uyumlu değil.");
    db.prepare(
      `INSERT INTO agent_versions (agent_id, version, name, department_id, expertise, instruction, provider, permissions, created_at, inference)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id, version, fields.name, fields.departmentId, fields.expertise, fields.instruction, fields.provider,
      JSON.stringify(allowed), now(), JSON.stringify(inference),
    );
  }

  function saveVersion(current: Agent, fields: AgentFields, allowed: Permission[]): Agent {
    const version = current.version + 1;
    addVersion(current.id, version, fields, allowed);
    db.prepare("UPDATE agents SET current_version = ?, updated_at = ? WHERE id = ?").run(version, now(), current.id);
    return getAgent(current.id);
  }

  function requireEditable(id: string, expectedVersion: number): Agent {
    const current = getAgent(id);
    if (current.status === "archived") throw new OfficeError(409, "Arşivdeki ajan düzenlenemez.");
    if (current.version !== expectedVersion) throw new OfficeError(409, "Ajan bu sırada değişti. Güncel kaydı yeniden açın.");
    return current;
  }

  const cleanFields = (fields: AgentFields): AgentFields => ({
    name: clean(fields.name, "Ad"),
    departmentId: fields.departmentId,
    expertise: clean(fields.expertise, "Uzmanlık"),
    instruction: clean(fields.instruction, "Talimat"),
    provider: fields.provider,
    inference: fields.inference,
  });

  return {
    listDepartments,
    listAgents,
    getAgent,
    listVersions,

    changeProviders(provider: Provider, inference?: ModelSettings, onlyCurrent = false) {
      if (inference && !validSettings(provider, inference)) throw new OfficeError(400, "Geçersiz model veya efor.");
      return transaction(db, () => {
        const changed = listAgents().filter((agent) => agent.status !== "archived" &&
          (agent.provider !== provider ? !onlyCurrent : inference &&
            (agent.inference.model !== inference.model || agent.inference.effort !== inference.effort)));
        for (const agent of changed) saveVersion(agent, { ...agent, provider, inference }, agent.permissions);
        return { changed: changed.length };
      });
    },

    // Önerisi olmayan ve zaten önerilen sağlayıcıdaki ajanın ayarı değişmez.
    applyRecommended() {
      return transaction(db, () => {
        let changed = 0;
        for (const agent of listAgents()) {
          const provider = recommendationOf(agent)?.provider;
          if (agent.status === "archived" || !provider || provider === agent.provider) continue;
          saveVersion(agent, { ...agent, provider, inference: undefined }, agent.permissions);
          changed += 1;
        }
        return { changed };
      });
    },

    createDepartment(name: string): Department {
      return transaction(db, () => {
        const value = clean(name, "Departman adı");
        requireFreeDepartmentName(value);
        const id = randomUUID();
        db.prepare(
          `INSERT INTO departments (id, name, position, created_at, updated_at)
           VALUES (?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM departments), ?, ?)`,
        ).run(id, value, now(), now());
        return getDepartment(id);
      });
    },

    updateDepartment(id: string, changes: { name?: string; status?: Department["status"] }): Department {
      return transaction(db, () => {
        const current = getDepartment(id);
        const name = changes.name === undefined ? current.name : clean(changes.name, "Departman adı");
        const status = changes.status ?? current.status;
        if (status === "active") requireFreeDepartmentName(name, id);
        if (status === "archived" && listAgents().some((item) => item.departmentId === id && item.status !== "archived")) {
          throw new OfficeError(409, "Departmandaki ajanlar taşınmadan veya arşivlenmeden departman arşivlenemez.");
        }
        db.prepare("UPDATE departments SET name = ?, status = ?, updated_at = ? WHERE id = ?").run(name, status, now(), id);
        return getDepartment(id);
      });
    },

    // Yeni ajanın izinleri boş başlar.
    createAgent(input: AgentFields): Agent {
      return transaction(db, () => {
        const fields = cleanFields(input);
        requireActiveDepartment(fields.departmentId);
        requireFreeAgentName(fields.name);
        const id = randomUUID();
        db.prepare(
          `INSERT INTO agents (id, position, current_version, created_at, updated_at)
           VALUES (?, (SELECT COALESCE(MAX(position), 0) + 1 FROM agents), 1, ?, ?)`,
        ).run(id, now(), now());
        addVersion(id, 1, fields, []);
        return getAgent(id);
      });
    },

    updateAgent(id: string, expectedVersion: number, changes: AgentChanges): Agent {
      return transaction(db, () => {
        const current = requireEditable(id, expectedVersion);
        const { permissions: requested, ...fieldChanges } = changes;
        const fields = cleanFields({ ...current, ...fieldChanges });
        if (current.provider !== fields.provider && !changes.inference) fields.inference = defaults(fields.provider);
        if (fields.departmentId !== current.departmentId) requireActiveDepartment(fields.departmentId);
        requireFreeAgentName(fields.name, id);
        const allowed = requested ?? current.permissions;
        // Üst sınır, ilk sürümün ve onayla genişletilmiş güncel sürümün yetkileridir.
        const ceiling = [...listVersions(id).at(-1)!.permissions, ...current.permissions];
        if (allowed.some((item) => !ceiling.includes(item))) {
          throw new OfficeError(403, "Ajanın yetki üst sınırı genişletilemez. Bu değişiklik ayrı onay gerektirir.");
        }
        return saveVersion(current, fields, allowed);
      });
    },

    // Yalnızca onay merkezinden çağrılır.
    widenAgent(id: string, expectedVersion: number, allowed: Permission[]): Agent {
      return transaction(db, () => {
        const current = requireEditable(id, expectedVersion);
        return saveVersion(current, current, allowed);
      });
    },

    setAgentStatus(id: string, status: AgentStatus): Agent {
      return transaction(db, () => {
        const current = getAgent(id);
        if (current.status === "archived" && status !== "archived") {
          requireActiveDepartment(current.departmentId);
          requireFreeAgentName(current.name, id);
        }
        db.prepare("UPDATE agents SET status = ?, updated_at = ? WHERE id = ?").run(status, now(), id);
        return getAgent(id);
      });
    },
  };
}

export type Office = ReturnType<typeof createOffice>;
