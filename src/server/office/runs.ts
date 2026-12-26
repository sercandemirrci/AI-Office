import type { DatabaseSync } from "node:sqlite";
import { OfficeError, type Office } from "./agents.ts";

const runColumns = `id, step_id AS stepId, kind, agent_id AS agentId, agent_version AS agentVersion, provider, adapter, model, effort,
  task, status, summary, detail, input_tokens AS inputTokens, output_tokens AS outputTokens, duration_ms AS durationMs,
  started_at AS startedAt, finished_at AS finishedAt`;

// Görev kuyruğundan önceki Faz 04 çalışmaları Genel projesine aittir.
const inProject = "COALESCE((SELECT t.project_id FROM steps s JOIN tasks t ON t.id = s.task_id WHERE s.id = runs.step_id), 'genel') = ?";

// Çalışma geçmişi. Denemeleri yalnızca görev motoru başlatır ve kapatır.
export function createRuns(db: DatabaseSync, office: Office) {
  return {
    getRun(projectId: string, id: string) {
      const run = db.prepare(`SELECT ${runColumns} FROM runs WHERE id = ? AND ${inProject}`).get(id, projectId);
      if (!run) throw new OfficeError(404, "Çalışma bulunamadı.");
      const events = db.prepare("SELECT sequence, type, text FROM events WHERE run_id = ? ORDER BY sequence").all(id);
      return { ...run, events };
    },
    listRuns(projectId: string, agentId: string) {
      office.getAgent(agentId);
      return db.prepare(`SELECT ${runColumns} FROM runs WHERE agent_id = ? AND ${inProject} ORDER BY started_at DESC, rowid DESC`).all(agentId, projectId);
    },
    listTaskRuns(taskId: string) {
      return db
        .prepare(`SELECT ${runColumns} FROM runs WHERE step_id IN (SELECT id FROM steps WHERE task_id = ?) ORDER BY started_at, rowid`)
        .all(taskId);
    },
  };
}
