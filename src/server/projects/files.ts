import { createHash, randomUUID } from "node:crypto";
import {
  closeSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { OfficeError } from "../office/agents.ts";
import { transaction } from "../office/database.ts";
import { binaryType } from "../mcp/client.ts";
import { requirePlainPath } from "./paths.ts";
import { indexDocument, removeDocument } from "./search.ts";

export interface StoredFile {
  id: string;
  projectId: string;
  taskId: string | null;
  kind: "belge" | "rapor";
  name: string;
  version: number;
  size: number;
  sha256: string;
  status: "active" | "archived";
  createdAt: string;
}

export const maxFileCharacters = 500_000;
const maxBinaryBytes = 8 * 1024 * 1024;
// Görsel ve 3D model, adına göre değil içeriğine göre tanınır. Aramaya yalnızca adı girer.
const searchable = (content: Buffer) => (binaryType(content) ? "" : content.toString("utf8"));
const columns = `id, project_id AS projectId, task_id AS taskId, kind, name, version, size, sha256, status, created_at AS createdAt`;
export const hashOf = (data: Buffer) => createHash("sha256").update(data).digest("hex");
// Diskteki yol yalnızca uygulamanın ürettiği kimliklerden oluşur. Kullanıcının verdiği ad yola girmez.
export const filePath = (directory: string, file: Pick<StoredFile, "projectId" | "id">) => join(directory, "dosyalar", file.projectId, file.id);

export function createFiles(db: DatabaseSync, directory: string) {
  const temporary = join(directory, "gecici");
  const review = join(directory, "inceleme");

  const get = (projectId: string, id: string): StoredFile => {
    const file = db.prepare(`SELECT ${columns} FROM artifacts WHERE id = ? AND project_id = ?`).get(id, projectId);
    if (!file) throw new OfficeError(404, "Dosya bulunamadı.");
    return file as unknown as StoredFile;
  };

  function add(input: { projectId: string; name: string; content: string | Buffer; kind: StoredFile["kind"]; taskId?: string; sourceKey?: string }): StoredFile {
    const name = input.name.trim();
    if (!name || /[\\/:*?"<>|\u0000-\u001f]/.test(name)) throw new OfficeError(400, "Dosya adı uygun değil.");
    const binary = Buffer.isBuffer(input.content);
    if (binary && !binaryType(input.content as Buffer)) throw new OfficeError(400, "Yalnızca görsel, GLB ve Blender dosyaları saklanabilir.");
    if (input.content.length > (binary ? maxBinaryBytes : maxFileCharacters)) throw new OfficeError(413, "Dosya çok büyük.");
    const id = randomUUID();
    const data = Buffer.isBuffer(input.content) ? input.content : Buffer.from(input.content, "utf8");
    const sha256 = hashOf(data);
    const draft = requirePlainPath(directory, join(temporary, id));
    const target = requirePlainPath(directory, filePath(directory, { projectId: input.projectId, id }));
    mkdirSync(temporary, { recursive: true });
    mkdirSync(join(target, ".."), { recursive: true });
    const handle = openSync(draft, "wx");
    try {
      writeFileSync(handle, data);
      fsyncSync(handle);
    } finally {
      closeSync(handle);
    }
    if (hashOf(readFileSync(draft)) !== sha256) throw new Error("Geçici dosya doğrulanamadı.");
    renameSync(draft, target);
    try {
      return transaction(db, () => {
        db.prepare(
          `INSERT INTO artifacts (id, project_id, task_id, kind, name, version, size, sha256, source_key, created_at)
           VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(version), 0) + 1 FROM artifacts WHERE project_id = ? AND name = ?), ?, ?, ?, ?)`,
        ).run(
          id, input.projectId, input.taskId ?? null, input.kind, name, input.projectId, name, data.length, sha256,
          input.sourceKey ?? null, new Date().toISOString(),
        );
        indexDocument(db, { kind: "file", id, projectId: input.projectId, title: name, body: searchable(data) });
        return get(input.projectId, id);
      });
    } catch (error) {
      rmSync(target, { force: true });
      throw error;
    }
  }

  function requireRemovable(projectId: string, id: string): StoredFile {
    const file = get(projectId, id);
    if (file.status !== "archived") throw new OfficeError(409, "Dosya silinmeden önce arşivlenmelidir.");
    return file;
  }

  return {
    add,
    get,
    requireRemovable,

    // Yalnızca onay merkezinden çağrılır. Kayıt önce silinir, yarım kalırsa dosya açılışta incelemeye taşınır.
    remove(projectId: string, id: string) {
      const path = requirePlainPath(directory, filePath(directory, requireRemovable(projectId, id)));
      transaction(db, () => {
        db.prepare("INSERT OR IGNORE INTO settings (key, value) SELECT 'silinen:' || source_key, '1' FROM artifacts WHERE id=? AND source_key IS NOT NULL").run(id);
        removeDocument(db, "file", id);
        db.prepare("DELETE FROM artifacts WHERE id = ?").run(id);
      });
      rmSync(path, { force: true });
    },

    list: (projectId: string) =>
      db.prepare(`SELECT ${columns} FROM artifacts WHERE project_id = ? ORDER BY created_at DESC, rowid DESC`).all(projectId) as unknown as StoredFile[],
    has: (sourceKey: string) => db.prepare("SELECT 1 FROM artifacts WHERE source_key = ? UNION ALL SELECT 1 FROM settings WHERE key = ?").get(sourceKey, "silinen:" + sourceKey) !== undefined,

    read(projectId: string, id: string): { file: StoredFile; content: Buffer } {
      const file = get(projectId, id);
      const path = requirePlainPath(directory, filePath(directory, file));
      const content = existsSync(path) ? readFileSync(path) : null;
      if (!content || hashOf(content) !== file.sha256) throw new OfficeError(409, "Dosyanın bütünlüğü doğrulanamadı.");
      return { file, content };
    },

    setStatus(projectId: string, id: string, status: StoredFile["status"]): StoredFile {
      // Önce okunur: bozuk dosya yeniden dizine eklenmez.
      const { file, content } = this.read(projectId, id);
      return transaction(db, () => {
        db.prepare("UPDATE artifacts SET status = ? WHERE id = ?").run(status, id);
        if (status === "archived") removeDocument(db, "file", id);
        else indexDocument(db, { kind: "file", id, projectId, title: file.name, body: searchable(content) });
        return get(projectId, id);
      });
    },

    // Yarım kalan ve kaydı olmayan dosyaları silmeden inceleme klasörüne taşır.
    reconcile(): number {
      let moved = 0;
      const quarantine = (path: string, name: string) => {
        mkdirSync(requirePlainPath(directory, review), { recursive: true });
        renameSync(path, join(review, `${Date.now()}-${name}`));
        moved += 1;
      };
      if (existsSync(requirePlainPath(directory, temporary))) readdirSync(temporary).forEach((name) => quarantine(join(temporary, name), name));
      const root = requirePlainPath(directory, join(directory, "dosyalar"));
      if (existsSync(root)) {
        for (const entry of readdirSync(root, { withFileTypes: true })) {
          const project = entry.name;
          // Bağlantının içine girilmez, yalnızca kendisi kenara alınır. Hedefindeki dosyalar yerinde kalır.
          if (!entry.isDirectory()) {
            quarantine(join(root, project), project);
            continue;
          }
          for (const id of readdirSync(join(root, project))) {
            if (!db.prepare("SELECT 1 FROM artifacts WHERE id = ? AND project_id = ?").get(id, project)) quarantine(join(root, project, id), id);
          }
        }
      }
      return moved;
    },
  };
}

export type Files = ReturnType<typeof createFiles>;
