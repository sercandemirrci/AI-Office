import type { DatabaseSync } from "node:sqlite";
import type { TaskStatus } from "../tasks/engine.ts";

export type NoticeKind = "teslim" | "hata" | "soru" | "hesap" | "kesinti" | "kota" | "kota_acik" | "ucret" | "onay" | "zaman";

export interface Notice {
  id: number;
  kind: NoticeKind;
  projectId: string | null;
  taskId: string | null;
  // Bildirimin konusu: görev, sağlayıcı veya onaylanacak işlem.
  subject: string;
  text: string;
  read: boolean;
  createdAt: string;
}

export interface NewNotice {
  // Olayın kendisinden türer. Aynı olay yeniden işlenirse ikinci bildirim oluşmaz.
  key: string;
  kind: NoticeKind;
  subject: string;
  text?: string;
  projectId?: string | null;
  taskId?: string | null;
}

// Kota beklemesi görev başına değil, sağlayıcı başına bir kez bildirilir.
const taskKinds: Partial<Record<TaskStatus, NoticeKind>> = {
  completed: "teslim", failed: "hata", waiting_user: "soru", waiting_connection: "hesap", interrupted: "kesinti",
};
const listLimit = 200;
const subjectLimit = 120;

export function createNotifications(db: DatabaseSync, touched: () => void) {
  function add(notice: NewNotice) {
    const subject = notice.subject.trim().split("\n")[0]!;
    db.prepare(
      `INSERT INTO notifications (event_key, kind, project_id, task_id, subject, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (event_key) DO NOTHING`,
    ).run(
      notice.key, notice.kind, notice.projectId ?? null, notice.taskId ?? null,
      subject.length > subjectLimit ? `${subject.slice(0, subjectLimit - 1)}…` : subject, notice.text ?? "", new Date().toISOString(),
    );
    touched();
  }

  return {
    add,

    // Görev değişikliğiyle aynı veritabanı işleminde çağrılır. Anahtar, durum değişikliğinin kayıt sırasıdır.
    taskChanged(taskId: string) {
      const task = db.prepare(
        `SELECT t.status, t.kind, t.request, t.project_id AS projectId,
           (SELECT MAX(e.sequence) FROM task_events e WHERE e.task_id = t.id AND e.type = 'task') AS sequence,
           (SELECT s.detail FROM steps s WHERE s.task_id = t.id AND s.status = t.status ORDER BY s.position LIMIT 1) AS detail
         FROM tasks t WHERE t.id = ?`,
      ).get(taskId) as { status: TaskStatus; kind: string; request: string; projectId: string; sequence: number; detail: string | null } | undefined;
      const kind = task && taskKinds[task.status];
      if (!kind || task.kind !== "task") return;
      add({
        key: `gorev:${taskId}:${task.sequence}`, kind, subject: task.request, projectId: task.projectId, taskId,
        text: kind === "teslim" ? "" : task.detail ?? "",
      });
    },

    list(): { unread: number; items: Notice[] } {
      const items = db.prepare(
        `SELECT id, kind, project_id AS projectId, task_id AS taskId, subject, text, read_at IS NOT NULL AS read, created_at AS createdAt
         FROM notifications ORDER BY id DESC LIMIT ?`,
      ).all(listLimit).map((row) => ({ ...row, read: Boolean(row.read) })) as unknown as Notice[];
      return { unread: Number(db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE read_at IS NULL").get()!.n), items };
    },

    // Verilen bildirime kadar olanları veya yalnızca seçileni okundu sayar.
    markRead(target: { id: number } | { through: number }) {
      const now = new Date().toISOString();
      if ("id" in target) db.prepare("UPDATE notifications SET read_at = ? WHERE id = ? AND read_at IS NULL").run(now, target.id);
      else db.prepare("UPDATE notifications SET read_at = ? WHERE id <= ? AND read_at IS NULL").run(now, target.through);
    },
    markKeyRead(key: string) {
      db.prepare("UPDATE notifications SET read_at = ? WHERE event_key = ? AND read_at IS NULL").run(new Date().toISOString(), key);
    },
  };
}

export type Notifications = ReturnType<typeof createNotifications>;
