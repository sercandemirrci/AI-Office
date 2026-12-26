import type { createRemoval, Removal } from "../projects/removal.ts";
import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { OfficeError, type Office } from "../office/agents.ts";
import { permissionLabels, type Permission } from "../office/permissions.ts";
import type { Outbound, SendRequest } from "../outbound/outbound.ts";
import type { Backups } from "../projects/backup.ts";
import type { Files } from "../projects/files.ts";
import type { Notifications } from "../schedule/notifications.ts";

export const approvalLifetimeMs = 30 * 60_000;

export type ApprovalAction = "yetki_genislet" | "dosya_sil" | "yedek_sil" | "kayit_sil" | "dis_gonder" | "arac_cagrisi";
export type ApprovalStatus = "pending" | "running" | "applied" | "rejected" | "expired" | "failed";

export interface ApprovalPreview {
  title: string;
  before: string;
  after: string;
  // İşlemin nasıl geri alınacağı veya alınamayacağı.
  undo: string;
}

export interface Approval {
  id: string;
  projectId: string | null;
  action: ApprovalAction;
  target: string;
  preview: ApprovalPreview;
  // Kullanıcının gördüğü içeriğin özeti. Karar bu özetle birlikte gönderilir.
  digest: string;
  status: ApprovalStatus;
  result: string | null;
  createdAt: string;
  expiresAt: number;
  decidedAt: string | null;
}

interface Payloads {
  kayit_sil: Removal;
  yetki_genislet: { agentId: string; expectedVersion: number; permissions: Permission[] };
  dosya_sil: { projectId: string; fileId: string };
  yedek_sil: { backupId: string };
  dis_gonder: SendRequest;
  arac_cagrisi: { callId: string };
}

interface Handler<P> {
  prepare(payload: P): { projectId: string | null; target: string; preview: ApprovalPreview };
  // Hedefin şu anki sürümü. Onay istendiğindeki değerden farklıysa işlem yapılmaz.
  version(payload: P): string;
  apply(payload: P, approvalId: string): string | Promise<string>;
  // Ret de bir işi sürdürüyorsa çağrılır.
  rejected?(payload: P): void;
}

const columns = `id, project_id AS projectId, action, target, preview, digest, status, result, created_at AS createdAt,
  expires_at AS expiresAt, decided_at AS decidedAt`;

// Onay tek bir işlem içindir. Karar, gösterilen içeriğe ve hedefin sürümüne bağlıdır.
export function createApprovals(db: DatabaseSync, services: {
  removal: ReturnType<typeof createRemoval>; office: Office; files: Files; backups: Backups; outbound: Outbound; notifications: Notifications; toolCalls: Handler<{ callId: string }>;
}) {
  const { office, files, backups, outbound, notifications } = services;
  const running = new Set<Promise<unknown>>();
  const names = (items: Permission[]) => items.map((item) => permissionLabels[item]).join(", ") || "Yetki yok";

  const handlers: { [A in ApprovalAction]: Handler<Payloads[A]> } = {
    yetki_genislet: {
      prepare({ agentId, expectedVersion, permissions }) {
        const agent = office.getAgent(agentId);
        if (agent.status === "archived") throw new OfficeError(409, "Arşivdeki ajan düzenlenemez.");
        if (agent.version !== expectedVersion) throw new OfficeError(409, "Ajan bu sırada değişti. Güncel kaydı yeniden açın.");
        if (permissions.every((item) => agent.permissions.includes(item))) throw new OfficeError(400, "Bu değişiklik yeni bir yetki eklemiyor.");
        return {
          projectId: null,
          target: agent.name,
          preview: {
            title: `${agent.name} ajanının yetkilerini genişlet`, before: names(agent.permissions), after: names(permissions),
            undo: "Yetki, ajan düzenleme ekranından geri alınabilir. Dosya ve komut erişimi bu onayla açılmaz.",
          },
        };
      },
      version: ({ agentId }) => {
        const agent = office.getAgent(agentId);
        return `${agent.version}:${agent.status}`;
      },
      apply({ agentId, expectedVersion, permissions }) {
        return `Ajanın ${office.widenAgent(agentId, expectedVersion, permissions).version}. sürümü oluşturuldu.`;
      },
    },
    kayit_sil: {
      prepare(payload) {
        const { project, tasks, artifacts, records } = services.removal.inspect(payload);
        const title = payload.taskId ? "Görevi sil" : "Projeyi sil";
        const target = payload.taskId ?? payload.projectId;
        return { projectId: null, target, preview: { title, before: String(payload.taskId ? tasks[0].request : project.name),
          after: payload.taskId ? "Görev ve çalışma geçmişi silinir. Arşiv dosyaları korunur." :
            `${tasks.length} görev, ${artifacts.length} dosya, ${records?.versions} stüdyo sürümü, ${records?.rooms.length} toplantı odası, ${records?.profiles.length} gelişim profili, proje hafızası ve zamanlamalar silinir.`,
          undo: "Kalıcı işlemdir. Önceden alınmış yedekler korunur." } };
      },
      version: payload => createHash("sha256").update(JSON.stringify(services.removal.inspect(payload))).digest("hex"),
      apply: payload => services.removal.apply(payload),
    },
    dosya_sil: {
      prepare({ projectId, fileId }) {
        const file = files.requireRemovable(projectId, fileId);
        return {
          projectId,
          target: `${file.name}, sürüm ${file.version}`,
          preview: {
            title: `${file.name} dosyasını kalıcı olarak sil`, before: `${file.size} bayt, arşivde`, after: "Dosya ve kaydı bulunmaz",
            undo: "Geri alınamaz. Daha önce alınmış yedeklerdeki kopyaları kalır.",
          },
        };
      },
      version({ projectId, fileId }) {
        const file = files.get(projectId, fileId);
        return `${file.sha256}:${file.status}`;
      },
      apply({ projectId, fileId }) {
        files.remove(projectId, fileId);
        return "Dosya silindi.";
      },
    },
    yedek_sil: {
      prepare({ backupId }) {
        const backup = backups.requireRemovable(backupId);
        const { projects, tasks, memory, files: fileCount } = backup.counts;
        return {
          projectId: null,
          target: `${backup.createdAt} tarihli yedek`,
          preview: {
            title: "Yedeği kalıcı olarak sil",
            before: `${projects} proje, ${tasks} görev, ${memory} hafıza kaydı, ${fileCount} dosya`, after: "Yedek klasörü bulunmaz",
            undo: "Geri alınamaz. Kullanılan veri ve diğer yedekler değişmez.",
          },
        };
      },
      version: ({ backupId }) => backups.fingerprint(backupId),
      apply({ backupId }) {
        backups.remove(backupId);
        return "Yedek silindi.";
      },
    },
    dis_gonder: { prepare: outbound.prepare, version: outbound.version, apply: outbound.send },
    arac_cagrisi: services.toolCalls,
  };

  const read = (row: Record<string, unknown>) => ({ ...row, preview: JSON.parse(String(row.preview)) }) as unknown as Approval;
  const get = (id: string): Approval => {
    const row = db.prepare(`SELECT ${columns} FROM approvals WHERE id = ?`).get(id);
    if (!row) throw new OfficeError(404, "Onay kaydı bulunamadı.");
    return read(row);
  };

  const noticeKey = (id: string) => `onay:${id}`;
  // Yalnızca beklenen durumdaki kayıt ilerler. Aynı onay bu yüzden ikinci kez kullanılamaz.
  const move = (id: string, from: ApprovalStatus, to: ApprovalStatus, result: string | null) => {
    if (from === "pending") notifications.markKeyRead(noticeKey(id));
    return db.prepare("UPDATE approvals SET status = ?, result = ?, decided_at = ? WHERE id = ? AND status = ?")
      .run(to, result, new Date().toISOString(), id, from).changes === 1;
  };

  function invalidate(reason: string, where = "1", ...values: SQLInputValue[]) {
    const old = db.prepare(`UPDATE approvals SET status = 'expired', result = ?, decided_at = ? WHERE status = 'pending' AND ${where} RETURNING id`)
      .all(reason, new Date().toISOString(), ...values);
    // Karar verilemeyen istek için bildirim okunmamış kalmaz.
    old.forEach((row) => notifications.markKeyRead(noticeKey(String(row.id))));
  }
  const expireOld = () => invalidate("Süresi doldu.", "expires_at <= ?", Date.now());

  function requirePending(id: string, digest: string): Approval {
    expireOld();
    const approval = get(id);
    if (approval.status !== "pending") throw new OfficeError(409, "Bu onay isteği daha önce sonuçlandı.");
    if (approval.digest !== digest) throw new OfficeError(409, "Gösterilen içerik güncel değil. Kaydı yeniden açın.");
    return approval;
  }

  return {
    get,
    list() {
      expireOld();
      return db.prepare(`SELECT ${columns} FROM approvals ORDER BY status = 'pending' DESC, created_at DESC, rowid DESC LIMIT 200`).all().map(read);
    },

    request<A extends ApprovalAction>(action: A, payload: Payloads[A]): Approval {
      const { projectId, target, preview } = handlers[action].prepare(payload);
      const version = handlers[action].version(payload);
      const id = randomUUID();
      const body = JSON.stringify(payload);
      const digest = createHash("sha256").update(JSON.stringify([id, action, body, version, preview])).digest("hex");
      invalidate("Yerine yeni bir istek açıldı.", "action = ? AND target = ? AND project_id IS ?", action, target, projectId);
      db.prepare(
        `INSERT INTO approvals (id, project_id, action, target, target_version, payload, preview, digest, status, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      ).run(id, projectId, action, target, version, body, JSON.stringify(preview), digest, new Date().toISOString(), Date.now() + approvalLifetimeMs);
      notifications.add({ key: noticeKey(id), kind: "onay", subject: preview.title, projectId });
      return get(id);
    },

    reject(id: string, digest: string): Approval {
      requirePending(id, digest);
      if (move(id, "pending", "rejected", "Kullanıcı reddetti.")) {
        const { action, payload } = db.prepare("SELECT action, payload FROM approvals WHERE id = ?").get(id) as { action: ApprovalAction; payload: string };
        (handlers[action] as Handler<unknown>).rejected?.(JSON.parse(payload));
      }
      return get(id);
    },

    async approve(id: string, digest: string): Promise<Approval> {
      const { action } = requirePending(id, digest);
      const row = db.prepare("SELECT payload, target_version AS version FROM approvals WHERE id = ?").get(id)!;
      const handler = handlers[action] as Handler<unknown>;
      const payload: unknown = JSON.parse(String(row.payload));
      let version: string | null = null;
      try {
        version = handler.version(payload);
      } catch {
        // Hedef artık yoksa sürümü de değişmiş sayılır.
      }
      if (version !== row.version) {
        move(id, "pending", "expired", "Hedef, onay istendikten sonra değişti.");
        throw new OfficeError(409, "Hedef, onay istendikten sonra değişti. İşlemi yeniden başlatın.");
      }
      if (!move(id, "pending", "running", null)) throw new OfficeError(409, "Bu onay isteği daha önce sonuçlandı.");
      // İşlem bitmeden veritabanı kapanmasın diye izlenir.
      const work = (async () => {
        try {
          move(id, "running", "applied", await handler.apply(payload, id));
        } catch (error) {
          move(id, "running", "failed", error instanceof OfficeError ? error.message : "İşlem tamamlanamadı.");
          throw error;
        }
      })();
      running.add(work);
      await work.finally(() => running.delete(work));
      return get(id);
    },

    invalidate: (reason: string) => invalidate(reason),
    withdraw: <A extends ApprovalAction>(action: A, payload: Payloads[A], reason: string) =>
      invalidate(reason, "action = ? AND payload = ?", action, JSON.stringify(payload)),
    settled: () => Promise.allSettled(running),

    // Önceki oturumun bekleyen onayları kullanılamaz. Yarım kalan işlem yinelenmez.
    start() {
      invalidate("Uygulama yeniden başlatıldı.");
      db.prepare("UPDATE approvals SET status = 'failed', result = 'Uygulama işlem sırasında kapandı. Sonucu kontrol edin.' WHERE status = 'running'").run();
    },
  };
}

export type Approvals = ReturnType<typeof createApprovals>;
