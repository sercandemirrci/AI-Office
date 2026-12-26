import { randomUUID } from "node:crypto";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { OfficeError, type Agent, type Office } from "../office/agents.ts";
import { transaction } from "../office/database.ts";
import type { Projects } from "./projects.ts";
import { indexDocument, removeDocument, searchDocuments, terms } from "./search.ts";

export const memoryKinds = ["tercih", "standart", "karar", "belge", "ders"] as const;
export const sensitivities = ["normal", "gizli"] as const;

export interface MemoryFields {
  kind: (typeof memoryKinds)[number];
  title: string;
  content: string;
  // gizli kayıt yerelde görünür ve aranır, modele gönderilmez.
  sensitivity: (typeof sensitivities)[number];
}

export interface NewMemory extends Omit<MemoryFields, "sensitivity"> {
  sensitivity?: MemoryFields["sensitivity"];
  agentId?: string;
  sourceTaskId?: string;
}

export interface MemoryEntry extends MemoryFields {
  id: string;
  scope: "company" | "project" | "agent";
  projectId: string | null;
  agentId: string | null;
  sourceTaskId: string | null;
  status: "active" | "archived";
  version: number;
  createdAt: string;
  updatedAt: string;
}

const columns = `id, CASE WHEN agent_id IS NOT NULL THEN 'agent' WHEN project_id IS NULL THEN 'company' ELSE 'project' END AS scope,
  project_id AS projectId, agent_id AS agentId, source_task_id AS sourceTaskId, kind, title, content, sensitivity, status, version,
  created_at AS createdAt, updated_at AS updatedAt`;

const contextLimit = 6_000;
const itemLimit = 1_200;

export function createMemory(db: DatabaseSync, office: Office, projects: Projects) {
  const all = (where: string, ...values: SQLInputValue[]) =>
    db.prepare(`SELECT ${columns} FROM memory_entries WHERE ${where}`).all(...values) as unknown as MemoryEntry[];

  // projectId null ise yalnızca şirket geneli, değilse yalnızca o projenin kayıtları açılır.
  const get = (projectId: string | null, id: string): MemoryEntry => {
    const [entry] = all("id = ? AND project_id IS ?", id, projectId);
    if (!entry) throw new OfficeError(404, "Hafıza kaydı bulunamadı.");
    return entry;
  };

  function save(entry: MemoryEntry) {
    db.prepare(
      `INSERT INTO memory_entries (id, project_id, agent_id, source_task_id, kind, title, content, sensitivity, status, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, title = excluded.title, content = excluded.content,
         sensitivity = excluded.sensitivity, status = excluded.status, version = excluded.version, updated_at = excluded.updated_at`,
    ).run(
      entry.id, entry.projectId, entry.agentId, entry.sourceTaskId, entry.kind, entry.title, entry.content, entry.sensitivity,
      entry.status, entry.version, entry.createdAt, entry.updatedAt,
    );
    db.prepare(
      `INSERT INTO memory_versions (entry_id, version, kind, title, content, sensitivity, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT DO NOTHING`,
    ).run(entry.id, entry.version, entry.kind, entry.title, entry.content, entry.sensitivity, entry.updatedAt);
    if (entry.status === "archived") removeDocument(db, "memory", entry.id);
    else indexDocument(db, { kind: "memory", id: entry.id, projectId: entry.projectId, title: entry.title, body: entry.content });
    return entry;
  }

  const clean = <T extends { title: string; content: string }>(fields: T): T => {
    const result = { ...fields, title: fields.title.trim(), content: fields.content.trim() };
    if (!result.title || !result.content) throw new OfficeError(400, "Başlık ve içerik boş olamaz.");
    return result;
  };

  function insert(projectId: string | null, input: NewMemory): MemoryEntry {
    if (projectId !== null) projects.requireActive(projectId);
    if (input.agentId) office.getAgent(input.agentId);
    if (input.sourceTaskId && !db.prepare("SELECT 1 FROM tasks WHERE id = ? AND project_id IS ?").get(input.sourceTaskId, projectId)) {
      throw new OfficeError(404, "Kaynak görev bu projede bulunamadı.");
    }
    const now = new Date().toISOString();
    const { kind, title, content } = clean(input);
    return save({
      id: randomUUID(), scope: input.agentId ? "agent" : projectId === null ? "company" : "project", projectId,
      agentId: input.agentId ?? null, sourceTaskId: input.sourceTaskId ?? null, kind, title, content,
      sensitivity: input.sensitivity ?? "normal", status: "active", version: 1, createdAt: now, updatedAt: now,
    });
  }

  return {
    get,
    list: (projectId: string | null) => all("project_id IS ? ORDER BY updated_at DESC, rowid DESC", projectId),
    versions(projectId: string | null, id: string) {
      get(projectId, id);
      return db
        .prepare("SELECT version, kind, title, content, sensitivity, created_at AS createdAt FROM memory_versions WHERE entry_id = ? ORDER BY version DESC")
        .all(id);
    },
    create: (projectId: string | null, input: NewMemory) => transaction(db, () => insert(projectId, input)),

    update(projectId: string | null, id: string, expectedVersion: number, changes: Partial<MemoryFields>): MemoryEntry {
      return transaction(db, () => {
        const entry = get(projectId, id);
        if (projectId !== null) projects.requireActive(projectId);
        if (entry.status === "archived") throw new OfficeError(409, "Arşivdeki kayıt düzenlenemez.");
        if (entry.version !== expectedVersion) throw new OfficeError(409, "Kayıt bu sırada değişti. Güncel kaydı yeniden açın.");
        return save({ ...clean({ ...entry, ...changes }), version: entry.version + 1, updatedAt: new Date().toISOString() });
      });
    },

    setStatus(projectId: string | null, id: string, status: MemoryEntry["status"]): MemoryEntry {
      return transaction(db, () => {
        if (projectId !== null) projects.requireActive(projectId);
        return save({ ...get(projectId, id), status, updatedAt: new Date().toISOString() });
      });
    },

    // Proje dersi yalnızca kullanıcının seçimiyle şirket hafızasına kopyalanır.
    promote(projectId: string, id: string): MemoryEntry {
      return transaction(db, () => {
        const { kind, title, content, sensitivity, status } = get(projectId, id);
        if (status !== "active") throw new OfficeError(409, "Arşivdeki kayıt paylaşılamaz.");
        if (sensitivity === "gizli") throw new OfficeError(409, "Gizli proje kaydı şirket geneliyle paylaşılamaz.");
        return insert(null, { kind, title, content });
      });
    },

    // Modele verilecek sınırlı bağlam. Gizli, arşivdeki, başka projeye veya başka ajana ait kayıt seçilmez.
    contextFor(projectId: string, agent: Agent, text: string): string | null {
      const visible = "status = 'active' AND sensitivity = 'normal' AND (agent_id IS NULL OR agent_id = ?)";
      const chosen = new Map<string, string>();
      let size = 0;
      const add = (id: string, label: string, title: string, content: string) => {
        if (chosen.has(id)) return;
        const body = content.length > itemLimit ? `${content.slice(0, itemLimit)} [Kısaltıldı]` : content;
        const block = `[${label}, kayıt ${id.slice(0, 8)}] ${title}\n${body}`;
        if (size + block.length > contextLimit) return;
        size += block.length;
        chosen.set(id, block);
      };
      const addEntry = (entry: MemoryEntry) =>
        add(entry.id, `${entry.scope === "company" ? "Şirket" : entry.scope === "agent" ? "Ajan" : "Proje"} ${entry.kind}, ${entry.updatedAt.slice(0, 10)}`, entry.title, entry.content);

      all(`${visible} AND project_id IS NULL AND kind IN ('tercih', 'standart') ORDER BY updated_at DESC`, agent.id).forEach(addEntry);
      if (agent.permissions.includes("oku")) {
        all(`${visible} AND project_id = ? AND kind = 'karar' ORDER BY updated_at DESC`, agent.id, projectId).forEach(addEntry);
        const words = terms(text).filter((word) => word.length >= 4).slice(0, 20);
        for (const hit of searchDocuments(db, projectId, words, { any: true, limit: 12 })) {
          if (hit.kind === "memory") all(`${visible} AND id = ? AND (project_id = ? OR project_id IS NULL)`, agent.id, hit.id, projectId).forEach(addEntry);
          if (hit.kind === "file") add(hit.id, "Proje dosyası", hit.title, hit.excerpt);
        }
      }
      return chosen.size ? [...chosen.values()].join("\n\n") : null;
    },
  };
}

export type Memory = ReturnType<typeof createMemory>;
