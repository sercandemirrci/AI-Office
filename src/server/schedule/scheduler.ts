import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { OfficeError, type Office } from "../office/agents.ts";
import { transaction } from "../office/database.ts";
import type { Projects } from "../projects/projects.ts";
import type { Engine } from "../tasks/engine.ts";
import type { Notifications } from "./notifications.ts";
import { checkRule, nextAfter, type Rule } from "./rule.ts";

// started: zamanında, caught_up: gecikmeli sıraya alındı. missed: kaçtı. skipped: önceki çalışma sürüyordu. failed: görev açılamadı.
export type ScheduleRunStatus = "started" | "caught_up" | "missed" | "skipped" | "failed";
export type ScheduleStatus = "active" | "paused" | "archived";

export interface ScheduleRun {
  plannedAt: number;
  status: ScheduleRunStatus;
  taskId: string | null;
  taskStatus: string | null;
  detail: string | null;
}

export interface ScheduleFields {
  request: string;
  // null ise işi Genel Müdür planlar.
  agentId: string | null;
  priority: 1 | 2 | 3;
  review: boolean;
  scenario: string | null;
  rule: Rule;
  zone: string;
  // Kaçırılan çalışmaların en sonuncusu bir kez sıraya alınır.
  catchUp: boolean;
}

export interface Schedule extends ScheduleFields {
  id: string;
  projectId: string;
  status: ScheduleStatus;
  // null ise başka çalışma kalmadı.
  nextAt: number | null;
  createdAt: string;
}

const columns = `id, project_id AS projectId, request, agent_id AS agentId, priority, review, scenario, rule, zone, catch_up AS catchUp,
  status, next_at AS nextAt, created_at AS createdAt`;
const read = (row: Record<string, unknown>) =>
  ({ ...row, review: Boolean(row.review), catchUp: Boolean(row.catchUp), rule: JSON.parse(String(row.rule)) }) as unknown as Schedule;

const tickMs = 15_000;
// Bu kadar gecikme zamanında çalışmış sayılır.
export const graceMs = 5 * 60_000;
const recordedMisses = 100;
const recentRuns = 10;

export function createScheduler(db: DatabaseSync, services: { engine: Engine; office: Office; projects: Projects; notifications: Notifications }) {
  const { engine, office, projects, notifications } = services;
  let timer: NodeJS.Timeout | undefined;

  const get = (projectId: string, id: string): Schedule => {
    const row = db.prepare(`SELECT ${columns} FROM schedules WHERE id = ? AND project_id = ?`).get(id, projectId);
    if (!row) throw new OfficeError(404, "Zamanlanmış iş bulunamadı.");
    return read(row);
  };
  const runsOf = (id: string) => db.prepare(
    `SELECT r.planned_at AS plannedAt, r.status, r.task_id AS taskId, t.status AS taskStatus, r.detail
     FROM schedule_runs r LEFT JOIN tasks t ON t.id = r.task_id WHERE r.schedule_id = ? ORDER BY r.planned_at DESC LIMIT ?`,
  ).all(id, recentRuns) as unknown as ScheduleRun[];
  const view = (schedule: Schedule) => ({ ...schedule, runs: runsOf(schedule.id) });

  function check(fields: ScheduleFields): ScheduleFields {
    const request = fields.request.trim();
    if (!request) throw new OfficeError(400, "Görev boş olamaz.");
    if (fields.agentId && office.getAgent(fields.agentId).status !== "active") throw new OfficeError(409, "Etkin olmayan ajana yeni görev verilemez.");
    return { ...fields, request, review: fields.review && fields.agentId !== null, rule: checkRule(fields.rule, fields.zone) };
  }

  function firstRun(fields: ScheduleFields, now: number): number {
    const at = nextAfter(fields.rule, fields.zone, now);
    if (at === null) throw new OfficeError(400, "Seçilen zaman geçmişte kaldı.");
    return at;
  }

  // Zaman ve görev aynı işlemde kaydedilir. Yarım kalırsa ikisi de yazılmaz ve sonraki kontrolde yeniden denenir.
  function runDue(schedule: Schedule, now: number) {
    const due: number[] = [];
    let next = schedule.nextAt;
    for (; next !== null && next <= now; next = nextAfter(schedule.rule, schedule.zone, next)) due.push(next);
    const planned = due.pop()!;
    const older = due.slice(-recordedMisses);
    const late = now - planned > graceMs;
    const advance = () => void db.prepare("UPDATE schedules SET next_at = ? WHERE id = ?").run(next, schedule.id);

    // Arşivdeki projenin işleri sessizce ertelenir.
    if (projects.get(schedule.projectId).status !== "active") return advance();

    const record = (at: number, status: ScheduleRunStatus, taskId: string | null, detail: string | null) =>
      void db.prepare(
        "INSERT INTO schedule_runs (schedule_id, planned_at, status, task_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
      ).run(schedule.id, at, status, taskId, detail, new Date(now).toISOString());
    const settle = (status: ScheduleRunStatus, taskId: string | null, detail: string | null) => {
      older.forEach((at) => record(at, "missed", null, null));
      record(planned, status, taskId, detail);
      advance();
      const missed = older.length + (late ? 1 : 0);
      const text = [
        missed > 0 && `AI Office kapalıyken veya bilgisayar uyurken ${missed} çalışma kaçırıldı.`,
        status === "caught_up" && "Sonuncusu sıraya alındı.",
        status === "missed" && "Telafi kapalı olduğu için sıraya alınmadı.",
        detail,
      ].filter(Boolean).join(" ");
      if (text) notifications.add({ key: `zaman:${schedule.id}:${planned}`, kind: "zaman", subject: schedule.request, text, projectId: schedule.projectId, taskId });
    };

    if (late && !schedule.catchUp) return transaction(db, () => settle("missed", null, null));
    const open = db.prepare(
      `SELECT 1 FROM schedule_runs r JOIN tasks t ON t.id = r.task_id
       WHERE r.schedule_id = ? AND t.status NOT IN ('completed', 'failed', 'cancelled')`,
    ).get(schedule.id);
    // Sonuçlanmayan işin üstüne yenisi eklenmez, bekleyen işler birikip kotayı tüketmez.
    if (open) return transaction(db, () => settle("skipped", null, "Önceki çalışma sonuçlanmadığı için yenisi eklenmedi."));
    try {
      engine.createTask(
        {
          request: schedule.request, projectId: schedule.projectId, priority: schedule.priority, review: schedule.review, origin: "schedule",
          requestKey: `zaman:${schedule.id}:${planned}`, ...(schedule.agentId && { agentId: schedule.agentId }), ...(schedule.scenario && { scenario: schedule.scenario }),
        },
        (taskId) => settle(late ? "caught_up" : "started", taskId, null),
      );
    } catch (error) {
      if (!(error instanceof OfficeError)) throw error;
      transaction(db, () => settle("failed", null, error.message));
    }
  }

  // Uyku ve saat değişikliği tek uzun zamanlayıcıyı şaşırtır. Bu yüzden saat kısa aralıklarla yeniden okunur.
  function tick(now = Date.now()) {
    const due = db.prepare(`SELECT ${columns} FROM schedules WHERE status = 'active' AND next_at <= ? ORDER BY next_at`).all(now).map(read);
    for (const schedule of due) {
      try {
        runDue(schedule, now);
      } catch (error) {
        // Bir kayıttaki hata öteki işlerin zamanını kaçırmaz.
        console.error("Zamanlanan iş işlenemedi:", error instanceof Error ? error.message : "bilinmeyen hata");
      }
    }
  }

  return {
    tick,
    list: (projectId: string) =>
      db.prepare(`SELECT ${columns} FROM schedules WHERE project_id = ? ORDER BY status = 'archived', next_at IS NULL, next_at, rowid`).all(projectId).map(read).map(view),
    get: (projectId: string, id: string) => view(get(projectId, id)),

    create(projectId: string, input: ScheduleFields, now = Date.now()) {
      projects.requireActive(projectId);
      const fields = check(input);
      const id = randomUUID();
      const stamp = new Date(now).toISOString();
      db.prepare(
        `INSERT INTO schedules (id, project_id, request, agent_id, priority, review, scenario, rule, zone, catch_up, status, next_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      ).run(
        id, projectId, fields.request, fields.agentId, fields.priority, fields.review ? 1 : 0, fields.scenario, JSON.stringify(fields.rule), fields.zone,
        fields.catchUp ? 1 : 0, firstRun(fields, now), stamp, stamp,
      );
      return view(get(projectId, id));
    },

    update(projectId: string, id: string, changes: Partial<ScheduleFields>, now = Date.now()) {
      projects.requireActive(projectId);
      const old = get(projectId, id);
      if (old.status === "archived") throw new OfficeError(409, "Arşivdeki iş düzenlenemez. Önce geri alın.");
      const fields = check({ ...old, ...changes });
      const moved = JSON.stringify(fields.rule) !== JSON.stringify(old.rule) || fields.zone !== old.zone;
      db.prepare(
        `UPDATE schedules SET request = ?, agent_id = ?, priority = ?, review = ?, scenario = ?, rule = ?, zone = ?, catch_up = ?, next_at = ?, updated_at = ? WHERE id = ?`,
      ).run(
        fields.request, fields.agentId, fields.priority, fields.review ? 1 : 0, fields.scenario, JSON.stringify(fields.rule), fields.zone, fields.catchUp ? 1 : 0,
        moved ? firstRun(fields, now) : old.nextAt, new Date(now).toISOString(), id,
      );
      return view(get(projectId, id));
    },

    // Duraklatılan süre içindeki zamanlar kaçırılmış sayılmaz.
    setStatus(projectId: string, id: string, status: ScheduleStatus, now = Date.now()) {
      projects.requireActive(projectId);
      const schedule = get(projectId, id);
      const nextAt = status === "active" && schedule.status !== "active" ? nextAfter(schedule.rule, schedule.zone, now) : schedule.nextAt;
      db.prepare("UPDATE schedules SET status = ?, next_at = ?, updated_at = ? WHERE id = ?").run(status, nextAt, new Date(now).toISOString(), id);
      return view(get(projectId, id));
    },

    start() {
      tick();
      timer = setInterval(tick, tickMs);
      timer.unref();
    },
    close: () => clearInterval(timer),
  };
}

export type Scheduler = ReturnType<typeof createScheduler>;
export type ScheduleView = ReturnType<Scheduler["get"]>;
