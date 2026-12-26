import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { OfficeError } from "../office/agents.ts";
import { transaction } from "../office/database.ts";

export interface Project {
  id: string;
  name: string;
  description: string;
  status: "active" | "archived";
  // false ise proje verisi sağlayıcılara gönderilmez. Demo ve yerel kayıt çalışır.
  providerSharing: boolean;
  createdAt: string;
}

export interface ProjectChanges {
  name?: string;
  description?: string;
  status?: Project["status"];
  providerSharing?: boolean;
}

export const defaultProjectId = "genel";
const columns = "id, name, description, status, provider_sharing AS providerSharing, created_at AS createdAt";
const read = (row: Record<string, unknown>) => ({ ...row, providerSharing: Boolean(row.providerSharing) }) as unknown as Project;
const lower = (text: string) => text.toLocaleLowerCase("tr");

export function createProjects(db: DatabaseSync) {
  const list = () => db.prepare(`SELECT ${columns} FROM projects ORDER BY created_at, rowid`).all().map(read);
  const get = (id: string): Project => {
    const row = db.prepare(`SELECT ${columns} FROM projects WHERE id = ?`).get(id);
    if (!row) throw new OfficeError(404, "Proje bulunamadı.");
    return read(row);
  };
  const requireName = (value: string, exceptId?: string) => {
    const name = value.trim();
    if (!name) throw new OfficeError(400, "Proje adı boş olamaz.");
    if (list().some((item) => item.id !== exceptId && item.status === "active" && lower(item.name) === lower(name))) {
      throw new OfficeError(409, "Bu adla kayıtlı bir proje var.");
    }
    return name;
  };

  return {
    list,
    get,
    requireActive(id: string): Project {
      const project = get(id);
      if (project.status !== "active") throw new OfficeError(409, "Arşivdeki proje değiştirilemez.");
      return project;
    },
    create(input: { name: string; description?: string }): Project {
      return transaction(db, () => {
        const id = randomUUID();
        const now = new Date().toISOString();
        db.prepare("INSERT INTO projects (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
          .run(id, requireName(input.name), input.description?.trim() ?? "", now, now);
        return get(id);
      });
    },
    update(id: string, changes: ProjectChanges): Project {
      return transaction(db, () => {
        const next = { ...get(id), ...changes };
        if (next.status === "archived") {
          if (id === defaultProjectId) throw new OfficeError(409, "Genel projesi arşivlenemez.");
          const open = db.prepare("SELECT 1 FROM tasks WHERE project_id = ? AND status NOT IN ('completed', 'failed', 'cancelled')").get(id);
          if (open) throw new OfficeError(409, "Projede açık görev var. Önce görevleri tamamlayın veya iptal edin.");
          next.name = next.name.trim() || get(id).name;
        } else {
          next.name = requireName(next.name, id);
        }
        db.prepare("UPDATE projects SET name = ?, description = ?, status = ?, provider_sharing = ?, updated_at = ? WHERE id = ?")
          .run(next.name, next.description.trim(), next.status, next.providerSharing ? 1 : 0, new Date().toISOString(), id);
        return get(id);
      });
    },
  };
}

export type Projects = ReturnType<typeof createProjects>;
