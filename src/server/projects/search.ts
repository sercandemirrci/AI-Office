import type { DatabaseSync } from "node:sqlite";

export type DocumentKind = "memory" | "task" | "file";

export interface SearchHit {
  kind: DocumentKind;
  id: string;
  title: string;
  excerpt: string;
  // null ise şirket geneline ait kayıttır.
  projectId: string | null;
}

// SQLite'ın kendi sadeleştirmesi ı harfini i ile eşleştirmez. Metin ve sorgu aynı işlevden geçer.
export function fold(text: string): string {
  return text.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i");
}

export const terms = (text: string) => [...new Set(fold(text).match(/[\p{L}\p{N}]+/gu) ?? [])];

export function indexDocument(
  db: DatabaseSync,
  document: { kind: DocumentKind; id: string; projectId: string | null; title: string; body: string },
) {
  const { kind, id, projectId, title, body } = document;
  removeDocument(db, kind, id);
  const { lastInsertRowid } = db
    .prepare("INSERT INTO search_documents (kind, ref_id, project_id, title, excerpt) VALUES (?, ?, ?, ?, ?)")
    .run(kind, id, projectId, title, body.replace(/\s+/g, " ").trim().slice(0, 240));
  db.prepare("INSERT INTO search_index (rowid, title, body) VALUES (?, ?, ?)").run(lastInsertRowid, fold(title), fold(body));
}

export function removeDocument(db: DatabaseSync, kind: DocumentKind, id: string) {
  const row = db.prepare("SELECT id FROM search_documents WHERE kind = ? AND ref_id = ?").get(kind, id);
  if (!row) return;
  db.prepare("DELETE FROM search_index WHERE rowid = ?").run(row.id!);
  db.prepare("DELETE FROM search_documents WHERE id = ?").run(row.id!);
}

export function indexTask(db: DatabaseSync, taskId: string) {
  const task = db.prepare("SELECT project_id, request, clarification FROM tasks WHERE id = ?").get(taskId)!;
  const outputs = db.prepare("SELECT output FROM steps WHERE task_id = ? AND kind = 'work' AND output IS NOT NULL ORDER BY position").all(taskId);
  indexDocument(db, {
    kind: "task", id: taskId, projectId: String(task.project_id), title: String(task.request).slice(0, 120),
    body: [task.request, task.clarification, ...outputs.map((item) => item.output)].filter(Boolean).join("\n"),
  });
}

// Kapsam filtresi sorgunun içindedir. Başka projenin kaydı sonuç kümesine hiç girmez.
export function searchDocuments(
  db: DatabaseSync,
  projectId: string,
  words: string[],
  options: { any?: boolean; limit?: number } = {},
): SearchHit[] {
  if (words.length === 0) return [];
  // Sözcük başı eşleşmesi Türkçe ekleri kapsar: "görev", "görevler" kaydını bulur.
  const match = words.map((word) => `"${word}"*`).join(options.any ? " OR " : " AND ");
  return db
    .prepare(
      `SELECT d.kind, d.ref_id AS id, d.title, d.excerpt, d.project_id AS projectId
       FROM search_index JOIN search_documents d ON d.id = search_index.rowid
       WHERE search_index MATCH ? AND (d.project_id = ? OR d.project_id IS NULL)
       ORDER BY bm25(search_index, 4.0, 1.0), d.id DESC LIMIT ?`,
    )
    .all(match, projectId, options.limit ?? 50) as unknown as SearchHit[];
}
