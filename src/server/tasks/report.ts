import type { DatabaseSync } from "node:sqlite";
import { OfficeError, type Office } from "../office/agents.ts";
import { createRuns } from "../office/runs.ts";
import { callsOfTask } from "../mcp/connections.ts";
import type { Provider } from "../providers/policy.ts";
import type { Origin } from "../quota/guard.ts";
import type { StepStatus, TaskKind, TaskStatus } from "./engine.ts";

export interface TaskFields {
  id: string;
  projectId: string;
  request: string;
  clarification: string | null;
  assignment: "direct" | "auto";
  kind: TaskKind;
  // schedule: zamanlayıcının eklediği, kullanıcının henüz başlatmadığı görev.
  origin: Origin;
  priority: 1 | 2 | 3;
  status: TaskStatus;
  activeMs: number;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

// Listede istek yalnızca başlık olarak gösterilir. Tamamı görevin kendi yolundan okunur.
const listedRequest = 300;

export interface TaskListItem extends TaskFields {
  // Çalışan adımın, yoksa en son adımın ajanı.
  agentId: string;
  stepsDone: number;
  stepsTotal: number;
  // Kullanıcı ilgisi bekleyen adımın açıklaması.
  detail: string | null;
}

interface StepFields {
  id: string;
  key: string;
  kind: "plan" | "work";
  agentId: string;
  reviewerId: string | null;
  role: string;
  goal: string;
  acceptance: string;
  status: StepStatus;
  detail: string | null;
  attempts: number;
  output: string | null;
  outputVersion: number;
}

export interface StepView extends StepFields {
  review: boolean;
  needsAnswer: boolean;
  writes: string[];
  dependsOn: string[];
}

export interface RunView {
  id: string;
  stepId: string;
  kind: string;
  agentId: string;
  agentVersion: number;
  provider: Provider;
  adapter: string;
  model: string;
  effort: string | null;
  status: string;
  summary: string | null;
  detail: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  durationMs: number | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface LogLine {
  // Görev kaydı ile çalışma kaydı ayrı sayıldığı için birlikte benzersiz bir anahtar oluşturur.
  id: string;
  step: string | null;
  type: string;
  text: string;
  createdAt: string;
}

export interface ChatMessage {
  taskId: string;
  text: string;
  reply: string | null;
  status: TaskStatus;
  detail: string | null;
  createdAt: string;
  finishedAt: string | null;
  // Bağlı aracın bu yanıt için ürettiği dosyalar.
  files: { id: string; name: string }[];
}

export interface Activity {
  agentId: string;
  status: StepStatus;
  projectId: string;
  taskId: string;
  kind: TaskKind;
}

// Ajanın son sonuçlanan adımı. Ofiste kısa süre "Teslim etti" veya "Hata aldı" olarak görünür.
export interface Delivery {
  agentId: string;
  status: "completed" | "failed";
  projectId: string;
  taskId: string;
  kind: TaskKind;
  finishedAt: string;
}

const taskColumns = `id, project_id AS projectId, request, clarification, assignment, kind, origin, priority, status, active_ms AS activeMs,
  created_at AS createdAt, updated_at AS updatedAt, finished_at AS finishedAt`;
const attention = "'waiting_user', 'waiting_connection', 'waiting_quota', 'interrupted', 'failed'";
// Bir ajanın birden çok açık adımı varsa bu sıradaki ilk durum gösterilir.
const activityOrder: StepStatus[] = ["running", "reviewing", "waiting_user", "waiting_connection", "waiting_quota", "interrupted", "queued"];

export const deliveryWindowMs = 10 * 60_000;

export function createTaskViews(db: DatabaseSync, office: Office) {
  const runs = createRuns(db, office);
  const roleName = (agentId: string, version: number) =>
    office.listVersions(agentId).find((item) => item.version === version)?.name ?? agentId;

  return {
    listTasks: (projectId: string) =>
      db
        .prepare(
          `SELECT ${taskColumns.replace("request, clarification", `substr(request, 1, ${listedRequest}) AS request, NULL AS clarification`)},
             (SELECT CASE WHEN s.phase = 'review' AND s.status = 'reviewing' THEN s.reviewer_id ELSE s.agent_id END FROM steps s
               WHERE s.task_id = tasks.id ORDER BY s.status IN ('running', 'reviewing') DESC, s.position DESC LIMIT 1) AS agentId,
             (SELECT COUNT(*) FROM steps s WHERE s.task_id = tasks.id AND s.status = 'completed') AS stepsDone,
             (SELECT COUNT(*) FROM steps s WHERE s.task_id = tasks.id) AS stepsTotal,
             (SELECT s.detail FROM steps s WHERE s.task_id = tasks.id AND s.status IN (${attention}) ORDER BY s.position LIMIT 1) AS detail
           FROM tasks WHERE project_id = ? AND kind = 'task' ORDER BY created_at DESC, rowid DESC`,
        )
        .all(projectId) as unknown as TaskListItem[],

    // Yalnızca kimlik ve durum döner. İçerik, görevin kendi proje yolundan okunur.
    listActivity(): Activity[] {
      const open = db
        .prepare(
          `SELECT CASE WHEN s.phase = 'review' AND s.reviewer_id IS NOT NULL THEN s.reviewer_id ELSE s.agent_id END AS agentId,
             s.status, t.project_id AS projectId, t.id AS taskId, t.kind
           FROM steps s JOIN tasks t ON t.id = s.task_id
           WHERE s.status IN (${activityOrder.map((item) => `'${item}'`).join(", ")}) AND t.status <> 'cancelled' ORDER BY s.queued_at`,
        )
        .all() as unknown as Activity[];
      const first = new Map<string, Activity>();
      for (const status of activityOrder) {
        for (const item of open) if (item.status === status && !first.has(item.agentId)) first.set(item.agentId, item);
      }
      return [...first.values()];
    },

    listDeliveries(now = Date.now()): Delivery[] {
      const recent = db
        .prepare(
          `SELECT s.agent_id AS agentId, s.status, t.project_id AS projectId, t.id AS taskId, t.kind, MAX(r.finished_at) AS finishedAt
           FROM runs r CROSS JOIN steps s ON s.id = r.step_id JOIN tasks t ON t.id = s.task_id
           WHERE r.finished_at >= ? AND s.status IN ('completed', 'failed') AND t.status <> 'cancelled'
           GROUP BY s.id ORDER BY MAX(r.finished_at) DESC, s.rowid DESC`,
        )
        .all(new Date(now - deliveryWindowMs).toISOString()) as unknown as Delivery[];
      const last = new Map<string, Delivery>();
      for (const item of recent) if (!last.has(item.agentId)) last.set(item.agentId, item);
      return [...last.values()];
    },

    listMessages: (projectId: string, agentId: string) =>
      db
        .prepare(
          `SELECT t.id AS taskId, t.request AS text, s.output AS reply, t.status, s.detail, t.created_at AS createdAt, t.finished_at AS finishedAt,
             (SELECT json_group_array(json_object('id', a.id, 'name', a.name)) FROM artifacts a WHERE a.task_id = t.id AND a.source_key LIKE 'arac:%') AS files
           FROM tasks t JOIN steps s ON s.task_id = t.id
           WHERE t.kind = 'chat' AND t.project_id = ? AND s.agent_id = ? ORDER BY t.created_at, t.rowid`,
        )
        .all(projectId, agentId).map((row) => ({ ...row, files: JSON.parse(String(row.files)) })) as unknown as ChatMessage[],

    // Başka projenin görevi, var olduğu belli edilmeden bulunamadı olarak döner.
    getTask(projectId: string, id: string) {
      const task = db.prepare(`SELECT ${taskColumns} FROM tasks WHERE id = ? AND project_id = ?`).get(id, projectId) as unknown as TaskFields | undefined;
      if (!task) throw new OfficeError(404, "Görev bulunamadı.");
      const steps = db
        .prepare(
          `SELECT s.id, s.key, s.kind, s.agent_id AS agentId, s.reviewer_id AS reviewerId, v.name AS role, s.goal, s.acceptance, s.status,
             s.detail, s.attempts, s.review, s.needs_answer AS needsAnswer, s.output, s.output_version AS outputVersion, s.writes
           FROM steps s JOIN agent_versions v ON v.agent_id = s.agent_id AND v.version = s.agent_version
           WHERE s.task_id = ? ORDER BY s.position`,
        )
        .all(id) as unknown as (StepFields & { review: number; needsAnswer: number; writes: string })[];
      const dependencies = db
        .prepare(
          `SELECT s.key AS step, b.key AS dependsOn FROM task_dependencies d JOIN steps s ON s.id = d.step_id
           JOIN steps b ON b.id = d.depends_on WHERE s.task_id = ? ORDER BY s.position, b.position`,
        )
        .all(id) as unknown as { step: string; dependsOn: string }[];
      const taskRuns = runs.listTaskRuns(id) as unknown as RunView[];
      const events = db
        .prepare(
          `SELECT 'g' || e.sequence AS id, s.key AS step, e.type, e.text, e.created_at AS createdAt, 0 AS source, e.sequence
             FROM task_events e LEFT JOIN steps s ON s.id = e.step_id WHERE e.task_id = ?
           UNION ALL
           SELECT e.run_id || ':' || e.sequence, s.key, e.type, e.text, e.created_at, 1, e.sequence
             FROM events e JOIN runs r ON r.id = e.run_id JOIN steps s ON s.id = r.step_id WHERE s.task_id = ?
           ORDER BY createdAt, source, sequence`,
        )
        .all(id, id)
        .map(({ source: _source, sequence: _sequence, ...line }) => line) as unknown as LogLine[];

      const review = (stepId: string) => taskRuns.filter((run) => run.stepId === stepId && run.kind === "review").at(-1)?.summary ?? null;
      const measured = taskRuns.filter((run) => run.inputTokens !== null || run.outputTokens !== null);
      const total = (key: "inputTokens" | "outputTokens") =>
        measured.length ? measured.reduce((sum, run) => sum + (run[key] ?? 0), 0) : null;

      return {
        ...task,
        steps: steps.map(({ writes, review: reviewed, needsAnswer, ...step }): StepView => ({
          ...step, review: Boolean(reviewed), needsAnswer: Boolean(needsAnswer), writes: JSON.parse(writes) as string[],
          dependsOn: dependencies.filter((item) => item.step === step.key).map((item) => item.dependsOn),
        })),
        runs: taskRuns,
        // Bağlı araçlara giden girdiler ve dönen sonuçlar.
        calls: callsOfTask(db, id),
        events,
        // Rapor kayıtlardan üretilir, ek model çağrısı yapmaz ve yarım kalan görevde de bulunur.
        report: {
          request: task.request,
          status: task.status,
          roles: [...new Set(taskRuns.map((run) => roleName(run.agentId, run.agentVersion)))],
          results: steps.filter((step) => step.kind === "work").map((step) => ({
            step: step.key, role: step.role, status: step.status, attempts: step.attempts,
            verification: step.review ? review(step.id) ?? "Kontrol bekleniyor" : "Kontrol istenmedi",
            output: step.output,
          })),
          activeMs: task.activeMs,
          usage: { inputTokens: total("inputTokens"), outputTokens: total("outputTokens"), runsWithoutUsage: taskRuns.length - measured.length },
          openItems: steps
            .filter((step) => !["completed", "queued", "running", "reviewing", "waiting"].includes(step.status))
            .map((step) => `${step.key}: ${step.detail ?? step.status}`),
        },
      };
    },
  };
}

export type TaskViews = ReturnType<typeof createTaskViews>;
export type TaskDetail = ReturnType<TaskViews["getTask"]>;

const statusLabels: Record<string, string> = {
  completed: "Tamamlandı", failed: "Başarısız", cancelled: "İptal edildi", blocked: "Engellendi", interrupted: "Kesildi",
};
const statusLabel = (status: string) => statusLabels[status] ?? status;

export function reportText(task: ReturnType<TaskViews["getTask"]>): string {
  const { report } = task;
  const known = (value: number | null) => value ?? "Bilinmiyor";
  return [
    "# Teslim raporu",
    `**Görev** ${task.id}\n**Durum** ${statusLabel(report.status)}\n**Bitiş** ${task.finishedAt ?? "-"}`,
    `## İstek\n\n${report.request}`,
    `## Çalışan roller\n\n${report.roles.join(", ") || "Hiçbiri"}`,
    `## Adımlar\n\n${report.results.map((item) => `### ${item.step}, ${item.role}\n\n${statusLabel(item.status)}. Deneme: ${item.attempts}. ${item.verification}\n\n${item.output ?? "Kabul edilmiş çıktı yok."}`).join("\n\n") || "Adım oluşturulmadı."}`,
    `## Kullanım\n\nEtkin süre: ${Math.round(report.activeMs / 1000)} sn. Giriş token: ${known(report.usage.inputTokens)}. Çıkış token: ${known(report.usage.outputTokens)}. Kullanımı bilinmeyen deneme: ${report.usage.runsWithoutUsage}.`,
    `## Açık maddeler\n\n${report.openItems.map((item) => `- ${item}`).join("\n") || "Yok."}`,
  ].join("\n\n") + "\n";
}
