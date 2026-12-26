import type { DatabaseSync } from "node:sqlite";
import { OfficeError } from "../office/agents.ts";
import type { Connection, ProviderAdapter, Quota } from "../providers/adapter.ts";
import type { OwnerConfirmation, Provider } from "../providers/policy.ts";

export const confirmationMs = 60 * 60_000;
export const defaultRuns = 10;
export const maxRuns = 50;
const recheckMs = 15 * 60_000;
const providers: Provider[] = ["claude", "codex"];

export type Origin = "user" | "schedule";
export type Permit = { ok: true; confirmation: OwnerConfirmation } | { ok: false; reason: string };

export interface GuardOptions {
  db: DatabaseSync;
  adapters: Record<Provider, ProviderAdapter>;
  // Kota veya hesap yeniden uygun olduğunda bekleyen işleri sıraya alır.
  onOpen: (provider: Provider, reason: "quota" | "connection") => void;
  onQuotaClosed: (provider: Provider, reason: string, retryAt: number | null) => void;
  // Kota nedeniyle duran sağlayıcının bilinen açılma zamanı.
  quotaPause: (provider: Provider) => { retryAt: number | null } | null;
  // Panelin yeniden okuması gereken bir gözlem kaydedildiğinde çağrılır.
  touched?: () => void;
}

interface Grant {
  confirmation: OwnerConfirmation;
  runsLeft: number;
}

// Gerçek modda ücret ve kota kapısı. Teyit yalnızca bellekte tutulur, yeniden başlatınca geçersizdir.
export function createGuard({ db, adapters, onOpen, onQuotaClosed, quotaPause, touched }: GuardOptions) {
  const grants = new Map<Provider, Grant>();
  const timers = new Map<Provider, NodeJS.Timeout>();
  const reading = new Map<Provider, Promise<Connection>>();
  // Teyit okunurken gelen ücret uyarısı veya geri alma, o teyidi geçersiz kılar.
  const revocations = { claude: 0, codex: 0 };
  let closed = false;

  function audit(provider: Provider, type: string, text: string) {
    db.prepare("INSERT INTO provider_events (provider, type, text, created_at) VALUES (?, ?, ?, ?)").run(provider, type, text, new Date().toISOString());
    touched?.();
  }

  function observe(provider: Provider, quota: Quota | null | undefined) {
    if (!quota) return;
    db.prepare(
      `INSERT INTO quota_observations (provider, source, state, windows, resets_at, observed_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (provider) DO UPDATE SET source = excluded.source, state = excluded.state, windows = excluded.windows,
         resets_at = excluded.resets_at, observed_at = excluded.observed_at`,
    ).run(provider, quota.source, quota.state, JSON.stringify(quota.windows), quota.resetsAt, new Date().toISOString());
    touched?.();
  }

  // Model isteği göndermez. Aynı anda gelen okumalar tek istemci çağrısını paylaşır.
  function read(provider: Provider, confirmation = grants.get(provider)?.confirmation): Promise<Connection> {
    const current = reading.get(provider);
    if (current && confirmation === grants.get(provider)?.confirmation) return current;
    const task = adapters[provider].connect(provider, confirmation).then((connection) => {
      observe(provider, connection.quota);
      return connection;
    }).finally(() => {
      if (reading.get(provider) === task) reading.delete(provider);
    });
    reading.set(provider, task);
    return task;
  }

  function current(provider: Provider): Permit {
    const grant = grants.get(provider);
    if (!grant) return { ok: false, reason: "Hesap ve ek ücret ayarları bu oturumda teyit edilmedi." };
    if (Date.now() - grant.confirmation.confirmedAt > confirmationMs) return { ok: false, reason: "Hesap teyidinin süresi doldu." };
    if (grant.runsLeft <= 0) return { ok: false, reason: "Bu teyit için izin verilen istek sayısı doldu." };
    return { ok: true, confirmation: grant.confirmation };
  }

  function revoke(provider: Provider, reason: string) {
    revocations[provider] += 1;
    if (grants.delete(provider)) audit(provider, "revoked", reason);
  }

  function schedule(provider: Provider) {
    clearTimeout(timers.get(provider));
    const pause = quotaPause(provider);
    // Claude açık veya dolu durumunu bildirmediği için kendiliğinden açılmaz.
    if (closed || !pause || pause.retryAt === null || provider !== "codex") return;
    const wait = pause.retryAt > Date.now() ? pause.retryAt - Date.now() + 1_000 : recheckMs;
    timers.set(provider, setTimeout(() => void recheck(provider).catch(() => schedule(provider)), Math.min(wait, 2_000_000_000)).unref());
  }

  // Resmî kota durumunu yeniden okur. Yüzdeden veya saatin geçmesinden kotanın açıldığı çıkarılmaz.
  async function recheck(provider: Provider): Promise<Connection> {
    const connection = await read(provider);
    if (closed) return connection;
    // Claude yalnızca yüzde bildirir. Yüzde kotanın açıldığını kanıtlamadığı için bekleyen işi kullanıcı sürdürür.
    if (provider === "claude") return connection;
    if (connection.quota?.state === "open" && quotaPause(provider)) {
      audit(provider, "quota_open", "Resmî durum kotanın açık olduğunu bildirdi.");
      onOpen(provider, "quota");
    } else if (connection.quota?.state === "exhausted") {
      onQuotaClosed(provider, "Abonelik kotası dolu.", connection.quota.resetsAt);
    }
    schedule(provider);
    return connection;
  }

  return {
    read: (provider: Provider) => read(provider),
    recheck,
    schedule,
    revoke,

    // Kullanıcının resmî hesap ekranındaki teyidini, o an okunan hesap ve istemci sürümüne bağlar.
    async confirm(provider: Provider, input: { plan: string; paidUsageOff: boolean; runs?: number }): Promise<Connection> {
      revoke(provider, "Yeni teyit istendi.");
      const revocation = revocations[provider];
      const draft: OwnerConfirmation = { provider, plan: input.plan, paidUsageOff: input.paidUsageOff, confirmedAt: Date.now() };
      const connection = await read(provider, draft);
      const accountOk = connection.state === "ready" || connection.quota?.state === "exhausted" && connection.reasons.length === 1;
      if (!accountOk) throw new OfficeError(409, `Teyit kabul edilmedi. ${connection.reasons.join(" ")}`);
      if (!connection.account || !connection.version) throw new OfficeError(409, "Teyit kabul edilmedi. Hesap kimliği veya istemci sürümü okunamadı.");
      if (revocations[provider] !== revocation) throw new OfficeError(409, "Teyit sırasında hesap durumu değişti. Ayarları yeniden kontrol edin.");
      const confirmation = { ...draft, account: connection.account, version: connection.version };
      grants.set(provider, { confirmation, runsLeft: input.runs ?? defaultRuns });
      audit(provider, "confirmed", `Plan ${input.plan}, istemci ${connection.version}, en fazla ${input.runs ?? defaultRuns} istek.`);
      onOpen(provider, "connection");
      return connection;
    },

    // Çalıştırmadan hemen önce çağrılır ve bir istek hakkı düşer.
    take(provider: Provider, origin: Origin): Permit {
      if (origin !== "user") return { ok: false, reason: "Zamanlanmış görev, sen başında değilken ek ücret ayarı doğrulanamadığı için kendiliğinden başlamaz." };
      const permit = current(provider);
      if (permit.ok) grants.get(provider)!.runsLeft -= 1;
      return permit;
    },

    observed(provider: Provider, quota: Quota | null | undefined, paidRisk: string | null | undefined) {
      observe(provider, quota);
      if (paidRisk) {
        audit(provider, "paid_risk", paidRisk);
        revoke(provider, paidRisk);
      }
      schedule(provider);
    },

    summary() {
      const since = (ms: number) => new Date(Date.now() - ms).toISOString();
      return providers.map((provider) => {
        const quota = db
          .prepare("SELECT source, state, windows, resets_at AS resetsAt, observed_at AS observedAt FROM quota_observations WHERE provider = ?")
          .get(provider);
        const grant = grants.get(provider);
        const permit = current(provider);
        const usage = (from: string) => db
          .prepare(
            `SELECT COUNT(*) AS runs, SUM(input_tokens) AS inputTokens, SUM(output_tokens) AS outputTokens,
               COALESCE(SUM(input_tokens IS NULL AND output_tokens IS NULL), 0) AS runsWithoutUsage, COALESCE(SUM(duration_ms), 0) AS durationMs
             FROM runs WHERE provider = ? AND started_at >= ?`,
          )
          .get(provider, from);
        return {
          provider,
          // Yerel token toplamından kalan kota hesaplanmaz.
          quota: quota ? { ...quota, windows: JSON.parse(String(quota.windows)) } : { state: "unknown" },
          confirmation: permit.ok
            ? { valid: true, plan: grant!.confirmation.plan, validUntil: grant!.confirmation.confirmedAt + confirmationMs, runsLeft: grant!.runsLeft }
            : { valid: false, reason: permit.reason },
          lastFiveHours: usage(since(5 * 60 * 60_000)),
          lastSevenDays: usage(since(7 * 24 * 60 * 60_000)),
          events: db.prepare("SELECT type, text, created_at AS createdAt FROM provider_events WHERE provider = ? ORDER BY id DESC LIMIT 20").all(provider),
        };
      });
    },

    close() {
      closed = true;
      timers.forEach((timer) => clearTimeout(timer));
    },
  };
}

export type Guard = ReturnType<typeof createGuard>;
