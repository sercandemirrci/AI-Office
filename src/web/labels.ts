import type { ApprovalAction, ApprovalStatus } from "../server/approvals/approvals.ts";
import type { AgentStatus } from "../server/office/agents.ts";
import type { MemoryFields } from "../server/projects/memory.ts";
import type { Send } from "../server/outbound/outbound.ts";
import type { ChannelKind } from "../server/outbound/targets.ts";
import type { Provider } from "../server/providers/policy.ts";
import type { NoticeKind } from "../server/schedule/notifications.ts";
import type { ScheduleRunStatus } from "../server/schedule/scheduler.ts";
import type { StepStatus, TaskStatus } from "../server/tasks/engine.ts";

export { permissionLabels } from "../server/office/permissions.ts";

export const managerId = "genel-mudur";

export type WorkStatus = StepStatus | TaskStatus;

export const statusLabels: Record<WorkStatus, string> = {
  waiting: "Önceki adımı bekliyor", planning: "Planlanıyor", queued: "Sırada", running: "Çalışıyor", reviewing: "Kontrolde",
  waiting_user: "Seni bekliyor", waiting_quota: "Kota bekliyor", waiting_connection: "Hesap teyidi bekliyor", interrupted: "Kesildi",
  completed: "Tamamlandı", failed: "Başarısız", cancelled: "İptal edildi", blocked: "Engellendi",
};

export const attention: WorkStatus[] = ["waiting_user", "waiting_connection", "waiting_quota", "interrupted"];
export const finished: WorkStatus[] = ["completed", "failed", "cancelled"];

export const providerLabels: Record<Provider, string> = { claude: "Claude Code", codex: "Codex" };

export const agentStatusLabels: Record<AgentStatus, string> = { active: "Etkin", disabled: "Kapalı", archived: "Arşivde" };

export const memoryLabels: Record<MemoryFields["kind"], string> = {
  tercih: "Tercih", standart: "Standart", karar: "Karar", belge: "Belge", ders: "Ders",
};

export const approvalLabels: Record<ApprovalStatus, string> = {
  pending: "Karar bekliyor", running: "Uygulanıyor", applied: "Uygulandı", rejected: "Reddedildi", expired: "Geçersiz", failed: "Başarısız",
};
export const approvalActions: Record<ApprovalAction, string> = {
  kayit_sil: "Kalıcı kayıt silme", yetki_genislet: "Yetki genişletme", dosya_sil: "Kalıcı dosya silme", yedek_sil: "Kalıcı yedek silme",
  dis_gonder: "Dışarı gönderim", arac_cagrisi: "Bağlı araç kullanımı",
};

export const noticeLabels: Record<NoticeKind, string> = {
  teslim: "Görev teslim edildi", hata: "Görev tamamlanamadı", soru: "Görev seni bekliyor", hesap: "Görev başlatılmayı bekliyor", kesinti: "Görev kesildi",
  kota: "Kota doldu", kota_acik: "Kota açıldı", ucret: "Güvenlik denetimi sağlayıcıyı durdurdu", onay: "Onayın bekleniyor", zaman: "Zamanlanmış iş",
};

export const scheduleRunLabels: Record<ScheduleRunStatus, string> = {
  started: "Sıraya alındı", caught_up: "Geç sıraya alındı", missed: "Kaçırıldı", skipped: "Atlandı", failed: "Açılamadı",
};

export const channelLabels: Record<ChannelKind, string> = { ntfy: "ntfy (telefon bildirimi)", telegram: "Telegram", yerel: "Bu bilgisayardaki program" };
export const sendLabels: Record<Send["status"], string> = { sending: "Gönderiliyor", sent: "Gönderildi", failed: "Gönderilmedi", unknown: "Sonucu belirsiz" };

export const scenarioLabels = {
  basarili: "Tek adımda tamamlanır", coklu: "Dört ajan sırayla çalışır", belirsiz: "Önce soru sorar", ret: "Kontrol bir düzeltme ister",
  gecici: "Geçici hatadan sonra tamamlanır", hata: "Hatayla biter", kota: "Kotada bekler", yavas: "Uzun sürer",
} as const;

export const priorityLabels = { 1: "Yüksek", 2: "Normal", 3: "Düşük" } as const;

const time = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short" });
const clock = new Intl.DateTimeFormat("tr-TR", { timeStyle: "medium" });
export const formatTime = (value: string | number) => time.format(new Date(value));
export const formatClock = (value: string) => clock.format(new Date(value));
export const formatNumber = (value: number | null | undefined) => (value === null || value === undefined ? "Bilinmiyor" : value.toLocaleString("tr-TR"));
export const formatDuration = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)} sn` : `${Math.floor(ms / 60_000)} dk ${Math.round((ms % 60_000) / 1000)} sn`);

export const firstLine = (text: string, limit = 90) => {
  const line = text.trim().split("\n")[0]!;
  return line.length > limit ? `${line.slice(0, limit - 1).trimEnd()}…` : line;
};
