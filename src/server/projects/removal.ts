import type { DatabaseSync } from "node:sqlite";
import { rmSync } from "node:fs";
import { OfficeError } from "../office/agents.ts";
import { transaction } from "../office/database.ts";
import { filePath, type Files } from "./files.ts";
import { requirePlainPath } from "./paths.ts";
import { removeDocument } from "./search.ts";

export type Removal = { projectId: string; taskId?: string };

export function createRemoval(db: DatabaseSync, files: Files, directory: string) {
  function inspect({ projectId, taskId }: Removal) {
    const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(projectId);
    if (!project) throw new OfficeError(404, "Proje bulunamadı.");
    if (!taskId && (projectId === "genel" || project.status !== "archived"))
      throw new OfficeError(409, "Önce projeyi arşivleyin. Genel proje korunur.");
    const tasks = db.prepare("SELECT id, request, status, updated_at FROM tasks WHERE project_id = ? AND (? IS NULL OR id = ?) ORDER BY id")
      .all(projectId, taskId ?? null, taskId ?? null);
    if (taskId && !tasks.length) throw new OfficeError(404, "Görev bulunamadı.");
    for (const t of tasks) {
      if (!["completed", "failed", "cancelled"].includes(String(t.status)) ||
        db.prepare("SELECT 1 FROM provider_slots p JOIN runs r ON r.id=p.run_id JOIN steps s ON s.id=r.step_id WHERE s.task_id=?").get(t.id!) ||
        db.prepare("SELECT 1 FROM sends WHERE task_id=? AND status='sending'").get(t.id!))
        throw new OfficeError(409, "Önce çalışan görevin ve gönderimin bitmesini bekleyin.");
    }
    const records = taskId ? undefined : {
      rooms: db.prepare("SELECT id,version FROM sessions_board WHERE project_id=? ORDER BY id").all(projectId),
      profiles: db.prepare("SELECT agent_id,version FROM coaching WHERE project_id=? ORDER BY agent_id").all(projectId),
      versions: db.prepare("SELECT count(*) n FROM studio WHERE project_id=?").get(projectId)!.n,
    };
    return { project, tasks, records, artifacts: taskId ? [] : files.list(projectId) };
  }
  function eraseTask(id: string) {
    const steps = "SELECT id FROM steps WHERE task_id=?";
    const sql = (statement: string) => db.prepare(statement).run(id);
    sql(`DELETE FROM events WHERE run_id IN (SELECT id FROM runs WHERE step_id IN (${steps}))`);
    sql(`DELETE FROM runs WHERE step_id IN (${steps})`);
    sql(`DELETE FROM tool_calls WHERE step_id IN (${steps})`);
    sql(`DELETE FROM file_locks WHERE step_id IN (${steps})`);
    sql(`DELETE FROM task_dependencies WHERE step_id IN (${steps})`);
    sql("DELETE FROM task_events WHERE task_id=?");
    sql("DELETE FROM steps WHERE task_id=?");
    sql("DELETE FROM sends WHERE task_id=?");
    sql("DELETE FROM notifications WHERE task_id=?");
    sql("UPDATE artifacts SET task_id=NULL WHERE task_id=?");
    sql("UPDATE schedule_runs SET task_id=NULL WHERE task_id=?");
    sql("UPDATE memory_entries SET source_task_id=NULL WHERE source_task_id=?");
    removeDocument(db, "task", id);
    sql("DELETE FROM tasks WHERE id=?");
  }
  return {
    inspect,
    apply(payload: Removal) {
      const paths = transaction(db, () => {
        const { tasks, artifacts } = inspect(payload);
        const id = payload.projectId;
        const paths = artifacts.map(file => requirePlainPath(directory, filePath(directory, file)));
        for (const task of tasks) eraseTask(String(task.id));
        if (payload.taskId) return paths;
        const sql = (statement: string) => db.prepare(statement).run(id);
        for (const file of artifacts) removeDocument(db, "file", file.id);
        sql("DELETE FROM artifacts WHERE project_id=?");
        for (const row of db.prepare("SELECT id FROM memory_entries WHERE project_id=?").all(id)) removeDocument(db, "memory", String(row.id));
        // Sürüm koruması aynı yazma işlemi içinde yalnızca silinen projenin geçmişi için kaldırılır.
        const trigger = String(db.prepare("SELECT sql FROM sqlite_master WHERE name='memory_versions_no_delete'").get()!.sql);
        db.exec("DROP TRIGGER memory_versions_no_delete");
        sql("DELETE FROM memory_versions WHERE entry_id IN (SELECT id FROM memory_entries WHERE project_id=?)");
        db.exec(trigger);
        sql("DELETE FROM memory_entries WHERE project_id=?");
        sql("DELETE FROM schedule_runs WHERE schedule_id IN (SELECT id FROM schedules WHERE project_id=?)");
        sql("DELETE FROM schedules WHERE project_id=?");
        sql("DELETE FROM notifications WHERE project_id=?");
        sql("DELETE FROM approvals WHERE project_id=?");
        sql("DELETE FROM projects WHERE id=?");
        return paths;
      });
      for (const path of paths) rmSync(path, { force: true });
      return payload.taskId ? "Görev silindi." : "Proje silindi.";
    },
  };
}
