import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toolless, type AdapterRequest, type AdapterResult, type Connection, type ProviderAdapter, type Quota } from "./adapter.ts";
import {
  claudeArgs, codexArgs, findClient, hasOfficialSignature, readClaudeStatus, readClaudeUsage, readCodexStatus,
} from "./clients.ts";
import { createChildEnv, evaluateClaude, evaluateCodex, readCodexQuotaState, type OwnerConfirmation, type Provider } from "./policy.ts";
import { schemaFor } from "./outputs.ts";
import { draftReader } from "./draft.ts";
import { runClient } from "./process.ts";
import { parseClaudeResult, parseCodexEvents } from "./results.ts";
import { createLineReader, findClaudeRisk, findCodexRisk, readLimitEvent, toMilliseconds } from "./risk.ts";

const defaults = {
  findClient: (provider: Provider, env: NodeJS.ProcessEnv) => findClient(provider, env),
  hasOfficialSignature, readClaudeStatus, readClaudeUsage, readCodexStatus, runClient,
};
export type CliDependencies = typeof defaults;

const text = (value: unknown) => (typeof value === "string" ? value : null);
const statuses = { ok: "completed", limit: "waiting_quota", error: "failed", unsafe: "failed" } as const;

const salt = randomBytes(16);
const accountHash = (...parts: unknown[]) =>
  parts.every((part) => typeof part === "string" && part) ? createHash("sha256").update(salt).update(parts.join("|")).digest("hex") : null;

const record = (value: unknown) => (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;

function readCodexQuota(limits: unknown): Quota {
  const rate = record(record(limits).rateLimits);
  const read = (source: Record<string, unknown>, name?: string): Quota["windows"] => [source.primary, source.secondary].flatMap((item) => {
    const { usedPercent, windowDurationMins, resetsAt } = (item ?? {}) as Record<string, unknown>;
    if (typeof usedPercent !== "number") return [];
    return [{ usedPercent, minutes: typeof windowDurationMins === "number" ? windowDurationMins : null, resetsAt: toMilliseconds(resetsAt), ...(name ? { name } : {}) }];
  });
  const windows = read(rate);
  // Bazı modellerin genel sınırdan ayrı sınırı vardır. Çalıştırma kararını yalnızca genel sınır etkiler.
  const extra = Object.values(record(record(limits).rateLimitsByLimitId)).map(record)
    .filter((item) => item.limitId !== rate.limitId).flatMap((item) => read(item, text(item.limitName) ?? text(item.limitId) ?? "Diğer sınır"));
  const state = readCodexQuotaState(limits);
  const full = windows.filter((item) => item.usedPercent >= 100);
  // Dolu pencerelerden birinin zamanı eksikse açılma zamanı bilinmiyor sayılır.
  const resetsAt = state === "exhausted" && full.length > 0 && full.every((item) => item.resetsAt !== null)
    ? Math.max(...full.map((item) => item.resetsAt!))
    : null;
  return { source: "Codex App Server", state, windows: [...windows, ...extra], resetsAt };
}

const windowMinutes: Record<string, number> = { session: 300, weekly_all: 10_080, weekly_scoped: 10_080 };

// Biçim tanınmıyorsa null döner, limit gösterilmez ve çalışma etkilenmez.
export function readClaudeQuota(usage: unknown): Quota | null {
  const limits = record(record(usage).rate_limits).limits;
  if (!Array.isArray(limits)) return null;
  const windows: Quota["windows"] = [];
  for (const item of limits.map(record)) {
    const percent = item.percent;
    if (typeof percent !== "number" || !Number.isFinite(percent)) continue;
    const reset = typeof item.resets_at === "string" ? Date.parse(item.resets_at) : NaN;
    const kind = String(item.kind);
    const scope = record(item.scope);
    const general = kind === "session" || kind === "weekly_all";
    windows.push({
      usedPercent: percent, minutes: windowMinutes[kind] ?? null, resetsAt: Number.isNaN(reset) ? null : reset,
      ...(general ? {} : { name: text(record(scope.model).display_name) ?? text(scope.display_name) ?? "Modele özel" }),
    });
  }
  if (windows.length === 0) return null;
  const full = windows.filter((item) => !item.name && item.usedPercent >= 100);
  return {
    source: "Claude Code", state: full.length > 0 ? "exhausted" : "open", windows,
    resetsAt: full.length > 0 && full.every((item) => item.resetsAt !== null) ? Math.max(...full.map((item) => item.resetsAt!)) : null,
  };
}

export function createCliAdapter(
  provider: Provider,
  parentEnv: NodeJS.ProcessEnv = process.env,
  overrides: Partial<CliDependencies> = {},
): ProviderAdapter {
  const deps = { ...defaults, ...overrides };
  // Hızlı mod kullanım kredisi harcadığı için Claude istemcisinde kapatılır.
  const env = { ...createChildEnv(parentEnv), CLAUDE_CODE_DISABLE_FAST_MODE: "1" };
  // Kapanışı doğrulanamayan süreçten sonra bu bağdaştırıcı yeni görev başlatmaz.
  let closureUnknown = false;

  async function inWorkspace<T>(work: (cwd: string) => Promise<T>): Promise<T> {
    const cwd = await mkdtemp(join(tmpdir(), "ai-office-"));
    try {
      return await work(cwd);
    } finally {
      await rm(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
    }
  }

  async function inspect(cwd: string, confirmation?: OwnerConfirmation): Promise<{ file: string; connection: Connection; quotaOnly: boolean }> {
    const connection: Connection = {
      provider, adapter: provider, state: "blocked", reasons: [], version: null, plan: null, account: null, quota: null,
      checkedAt: new Date().toISOString(), capabilities: toolless,
    };
    let file = "";
    let quotaOnly = false;
    try {
      const found = await deps.findClient(provider, parentEnv);
      if (!found) {
        connection.setup = "missing";
        connection.reasons.push("Resmî istemci bu bilgisayarda bulunamadı.");
        return { file, connection, quotaOnly };
      }
      file = found;
      // İmza doğrulanmadan istemci çalıştırılmaz.
      if (!(await deps.hasOfficialSignature(provider, file, env))) {
        connection.reasons.push("İstemcinin resmî imzası doğrulanamadı.");
        return { file, connection, quotaOnly };
      }
      const [version] = await Promise.all([
        deps.runClient(file, ["--version"], { cwd, env, timeoutMs: 20_000 }),
        provider === "claude"
          ? Promise.all([deps.readClaudeStatus(file, cwd, env), deps.readClaudeUsage(file, cwd, env).catch(() => null)]).then(([status, usage]) => {
              const { subscriptionType, orgId, email, loggedIn } = (status ?? {}) as Record<string, unknown>;
              if (loggedIn === false) connection.setup = "signed_out";
              connection.plan = text(subscriptionType);
              connection.account = accountHash(orgId, email);
              connection.reasons.push(...evaluateClaude(status, parentEnv, confirmation).reasons);
              connection.quota = readClaudeQuota(usage);
              if (record(record(record(usage).rate_limits).extra_usage).is_enabled === true) {
                connection.reasons.push("Claude hesabında kullanım kredileri açık.");
              }
              if (connection.quota?.state === "exhausted") {
                quotaOnly = connection.reasons.length === 0;
                connection.reasons.push("Claude abonelik kotası dolu.");
              }
            })
          : deps.readCodexStatus(file, cwd, env).then(({ account, limits }) => {
              if (account === null) {
                connection.setup = "signed_out";
                connection.reasons.push("Codex oturumu açık değil.");
                return;
              }
              connection.plan = text((account as Record<string, unknown> | null)?.planType);
              connection.account = accountHash((limits as Record<string, unknown> | null)?.accountId);
              connection.quota = readCodexQuota(limits);
              const verdict = evaluateCodex(account, limits, parentEnv, confirmation);
              connection.reasons.push(...verdict.reasons);
              quotaOnly = verdict.quotaOnly;
            }),
      ]);
      connection.version = version.stdout.trim() || null;
      const before = connection.reasons.length;
      if (!connection.version) connection.reasons.push("İstemci sürümü okunamadı.");
      if (confirmation?.account && confirmation.account !== connection.account) connection.reasons.push("Teyitten sonra hesap değişti.");
      if (confirmation?.version && confirmation.version !== connection.version) connection.reasons.push("Teyitten sonra istemci sürümü değişti.");
      if (connection.reasons.length > before) quotaOnly = false;
    } catch {
      connection.reasons.push("Resmî istemcinin giriş durumu okunamadı.");
      quotaOnly = false;
    }
    if (closureUnknown) {
      connection.reasons.push("Önceki sürecin kapandığı doğrulanamadı.");
      quotaOnly = false;
    }
    if (connection.reasons.length === 0) connection.state = "ready";
    return { file, connection, quotaOnly };
  }

  return {
    name: provider,
    model: provider === "claude" ? "haiku" : "istemci varsayılanı",
    connect: (_provider, confirmation) => inWorkspace(async (cwd) => (await inspect(cwd, confirmation)).connection),
    run: (request: AdapterRequest) =>
      inWorkspace(async (cwd): Promise<AdapterResult> => {
        const finish = (result: AdapterResult) => {
          request.onEvent?.({ type: "finished", text: result.detail ?? "Görev tamamlandı." });
          return result;
        };
        const empty = { data: null, usage: null, durationMs: 0, retryable: false, closed: true };
        const schema = schemaFor(request.output, Boolean(request.tools?.length));
        const { file, connection, quotaOnly } = await inspect(cwd, request.confirmation);
        let quota = connection.quota;
        if (connection.state !== "ready") {
          return finish({
            ...empty, status: quotaOnly ? "waiting_quota" : "blocked", detail: connection.reasons.join(" "), quota, retryAt: quota?.resetsAt ?? null,
          });
        }

        const schemaFile = join(cwd, "sema.json");
        await writeFile(schemaFile, JSON.stringify(schema));
        request.onEvent?.({ type: "started", text: `${request.role} görevi başlattı.` });
        // Olaylar gelirken denetlenir. Araç, anahtar veya ücretli kullanım belirtisi süreci hemen durdurur.
        const guard = new AbortController();
        let paidRisk: string | null = null;
        const preview = draftReader(provider, request.output === "report" ? request.onDraft : undefined);
        const watch = createLineReader((event) => {
          paidRisk ??= provider === "claude" ? findClaudeRisk(event) : findCodexRisk(event);
          if (paidRisk) guard.abort();
          else preview(event);
          const limit = provider === "claude" ? readLimitEvent(event) : null;
          if (limit) quota = { source: "Claude Code", state: limit.exhausted ? "exhausted" : "open", windows: quota?.windows ?? [], resetsAt: limit.exhausted ? limit.resetsAt : null };
        });
        const run = await deps.runClient(file, provider === "claude" ? claudeArgs(schema, request.inference) : codexArgs(schemaFile, request.inference), {
          cwd, env, timeoutMs: request.timeoutMs, onSpawn: request.onProcess,
          signal: request.signal ? AbortSignal.any([request.signal, guard.signal]) : guard.signal,
          onOutput: watch,
          input: `${request.instruction}\n\nYanıtı yalnızca şu JSON şemasına uygun ver: ${JSON.stringify(schema)}\n\nGörev:\n${request.task}`,
        });
        // Satır sonu olmadan biten son olay da denetlenir.
        watch("\n");
        if (!run.closed) closureUnknown = true;
        const base = { ...empty, durationMs: run.durationMs, closed: run.closed, quota };
        if (paidRisk) return finish({ ...base, status: "blocked", detail: paidRisk, paidRisk });
        if (run.status === "cancelled") return finish({ ...base, status: "cancelled", detail: "Görev durduruldu." });
        if (run.status === "timed_out") return finish({ ...base, status: "timed_out", detail: "Süre sınırı aşıldı." });
        const parsed = provider === "claude" ? parseClaudeResult(run.stdout, request.output) : parseCodexEvents(run.stdout, request.output);
        if (parsed.outcome === "ok" && run.status !== "completed") {
          return finish({ ...base, status: "failed", detail: "İstemci hatalı çıkış kodu verdi." });
        }
        if (parsed.outcome === "ok" && provider === "claude" && quota?.state === "exhausted") {
          paidRisk = "Claude kotanın dolduğunu bildirdiği hâlde yanıt verdi. Ücretli kullanım olmadığı doğrulanamadı.";
          return finish({ ...base, status: "blocked", detail: paidRisk, paidRisk });
        }
        let retryAt = parsed.resetsAt ?? null;
        if (parsed.outcome === "limit" && provider === "codex") {
          // Hata metni yerine resmî kota okunur. Bu okuma model isteği göndermez.
          const after = (await inspect(cwd, request.confirmation)).connection.quota;
          if (after) base.quota = after;
          retryAt = after?.resetsAt ?? null;
        }
        return finish({
          ...base, retryAt, status: statuses[parsed.outcome], data: parsed.data ?? null, retryable: parsed.retryable ?? false,
          usage: parsed.usage ?? null, detail: parsed.detail ?? null,
        });
      }),
  };
}
