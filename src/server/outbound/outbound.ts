import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { OfficeError } from "../office/agents.ts";
import type { Mode } from "../office/database.ts";
import type { Projects } from "../projects/projects.ts";
import type { Secrets } from "./secret.ts";
import { deliver, kinds, maxTextBytes, type ChannelKind, type OutgoingRequest, type SendResult, type TargetInput } from "./targets.ts";

export interface Channel {
  id: string;
  kind: ChannelKind;
  name: string;
  host: string;
  createdAt: string;
}

export interface Send {
  id: string;
  channelName: string;
  taskId: string;
  text: string;
  status: "sending" | SendResult["status"];
  detail: string | null;
  createdAt: string;
}

export interface SendRequest {
  projectId: string;
  taskId: string;
  channelId: string;
  text: string;
}

export function createOutbound(db: DatabaseSync, options: { mode: Mode; projects: Projects; secrets: Secrets; timeoutMs?: number }) {
  const { mode, projects, secrets, timeoutMs } = options;
  const active = new Set<AbortController>();

  // Demo dışarı bağlanmaz. Yalnızca bu bilgisayardaki deneme adresi kullanılabilir.
  function requireAllowed(kind: ChannelKind) {
    if (mode === "demo" && kind !== "yerel") throw new OfficeError(409, "Demo modu dışarı bağlanmaz. Yalnızca bu bilgisayardaki bir adres eklenebilir.");
  }

  function getChannel(id: string): Channel & { secret: string } {
    const row = db.prepare("SELECT id, kind, name, secret, created_at AS createdAt FROM channels WHERE id = ? AND status = 'active'").get(id);
    if (!row) throw new OfficeError(404, "Bağlantı bulunamadı.");
    return { ...row, host: kinds[row.kind as ChannelKind].host } as unknown as Channel & { secret: string };
  }

  function requireOpenProject(id: string) {
    if (!projects.requireActive(id).providerSharing) throw new OfficeError(409, "Bu projenin verisi paylaşıma kapalı. Dışarı gönderilemez.");
  }

  // Gönderimden önce ve onay sırasında aynı koşullar yeniden denetlenir.
  function check({ projectId, taskId, channelId, text }: SendRequest) {
    if (db.prepare("SELECT 1 FROM settings WHERE key = 'emergency_stop'").get()) throw new OfficeError(409, "Tüm işlemler durduruldu. Göndermek için önce kuyruğu yeniden açın.");
    requireOpenProject(projectId);
    const channel = getChannel(channelId);
    requireAllowed(channel.kind);
    const task = db.prepare("SELECT status FROM tasks WHERE id = ? AND project_id = ? AND kind = 'task'").get(taskId, projectId);
    if (!task) throw new OfficeError(404, "Görev bulunamadı.");
    if (task.status !== "completed") throw new OfficeError(409, "Yalnızca tamamlanan görevin sonucu gönderilebilir.");
    if (!text.trim()) throw new OfficeError(400, "Gönderilecek metin boş olamaz.");
    if (Buffer.byteLength(text, "utf8") > maxTextBytes) throw new OfficeError(400, "Metin çok uzun. Kısaltıp yeniden deneyin.");
    const earlier = db.prepare("SELECT status, created_at AS createdAt FROM sends WHERE channel_id = ? AND task_id = ? ORDER BY rowid DESC").all(channelId, taskId);
    if (earlier.some((item) => item.status === "unknown" || item.status === "sending")) {
      throw new OfficeError(409, "Önceki gönderimin sonucu belirsiz. Önce görev sayfasında ulaşıp ulaşmadığını işaretleyin.");
    }
    return { channel, sentAt: earlier.find((item) => item.status === "sent")?.createdAt as string | undefined };
  }

  return {
    channels: (): Channel[] =>
      db.prepare("SELECT id, kind, name, created_at AS createdAt FROM channels WHERE status = 'active' ORDER BY rowid").all()
        .map((row) => ({ ...row, host: kinds[row.kind as ChannelKind].host })) as unknown as Channel[],

    async addChannel(input: { kind: ChannelKind; name: string } & TargetInput): Promise<Channel> {
      requireAllowed(input.kind);
      const name = input.name.trim();
      if (!name) throw new OfficeError(400, "Bağlantı adı boş olamaz.");
      const secret = await secrets.protect(JSON.stringify(kinds[input.kind].check(input)));
      const id = randomUUID();
      db.prepare("INSERT INTO channels (id, kind, name, secret, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)").run(id, input.kind, name, secret, new Date().toISOString());
      const { secret: _secret, ...channel } = getChannel(id);
      return channel;
    },

    // Adres silinir. Kayıt, geçmiş gönderimlerin hangi bağlantıyla yapıldığını göstermek için kalır.
    removeChannel(id: string) {
      getChannel(id);
      db.prepare("UPDATE channels SET status = 'removed', secret = '' WHERE id = ?").run(id);
    },

    prepare(request: SendRequest) {
      const { channel, sentAt } = check(request);
      return {
        projectId: request.projectId,
        target: `${channel.name} (${channel.host}), görev ${request.taskId.slice(0, 8)}`,
        preview: {
          title: `Sonucu ${channel.name} bağlantısına gönder`,
          before: sentAt ? "Bu görevin sonucu bu bağlantıya daha önce gönderildi. Onaylarsan ikinci bir ileti gider." : "Bu bağlantıya gönderilmedi",
          after: request.text, undo: kinds[channel.kind].undo,
        },
      };
    },

    version(request: SendRequest) {
      const { channel, sentAt } = check(request);
      return createHash("sha256").update(JSON.stringify([channel.id, channel.secret, sentAt ?? null])).digest("hex");
    },

    // Yalnızca onay merkezinden çağrılır. Kayıt istekten önce yazılır ve onay başına tek satır olabilir.
    async send(request: SendRequest, approvalId: string): Promise<string> {
      const { channel } = check(request);
      const kind = kinds[channel.kind];
      const stop = new AbortController();
      const id = randomUUID();
      const finish = ({ status, detail }: SendResult) => void db.prepare("UPDATE sends SET status = ?, detail = ? WHERE id = ?").run(status, detail, id);
      db.prepare("INSERT INTO sends (id, approval_id, channel_id, project_id, task_id, text, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'sending', ?)")
        .run(id, approvalId, channel.id, request.projectId, request.taskId, request.text, new Date().toISOString());
      active.add(stop);
      try {
        let outgoing: OutgoingRequest;
        try {
          // Saklanan adres de izin listesinden yeniden geçer.
          outgoing = kind.request(kind.check(JSON.parse(await secrets.reveal(channel.secret)) as TargetInput), request.text);
          if (stop.signal.aborted) throw new OfficeError(409, "Gönderim durduruldu. Metin gönderilmedi.");
        } catch (error) {
          finish({ status: "failed", detail: error instanceof OfficeError ? error.message : "Adres okunamadı. Metin gönderilmedi." });
          throw error;
        }
        const result = await deliver(outgoing, stop.signal, timeoutMs);
        finish(result);
        if (result.status !== "sent") throw new OfficeError(502, result.detail);
        return result.detail;
      } finally {
        active.delete(stop);
      }
    },

    sends: (projectId: string): Send[] =>
      db.prepare(
        `SELECT s.id, c.name AS channelName, s.task_id AS taskId, s.text, s.status, s.detail, s.created_at AS createdAt
         FROM sends s JOIN channels c ON c.id = s.channel_id WHERE s.project_id = ? ORDER BY s.rowid DESC LIMIT 200`,
      ).all(projectId) as unknown as Send[],

    // Sonucu belirsiz gönderimi kullanıcı hedefe bakarak kapatır.
    settle(projectId: string, id: string, arrived: boolean) {
      const changed = db.prepare("UPDATE sends SET status = ?, detail = ? WHERE id = ? AND project_id = ? AND status = 'unknown'")
        .run(arrived ? "sent" : "failed", arrived ? "Ulaştığını sen işaretledin." : "Ulaşmadığını sen işaretledin.", id, projectId).changes;
      if (changed === 0) throw new OfficeError(409, "Bu gönderimin sonucu zaten belli.");
    },

    // Başlamış istek geri çekilemez. Sonucu belirsiz olarak kaydedilir.
    abort: () => active.forEach((stop) => stop.abort()),

    start() {
      db.prepare("UPDATE sends SET status = 'unknown', detail = 'Uygulama gönderim sırasında kapandı. Metin ulaşmış olabilir.' WHERE status = 'sending'").run();
    },
  };
}

export type Outbound = ReturnType<typeof createOutbound>;
