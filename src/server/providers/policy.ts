export type Provider = "claude" | "codex";

// Kullanıcının resmî hesap ekranından verdiği kısa süreli teyit. İstemciler otomatik yükleme ayarını bildirmez.
export interface OwnerConfirmation {
  provider: Provider;
  plan: string;
  paidUsageOff: boolean;
  confirmedAt: number;
  // Teyit sırasında okunan hesap özeti ve istemci sürümü. Değişirse teyit geçersizdir.
  account?: string;
  version?: string;
}

export interface Verdict {
  allowed: boolean;
  reasons: string[];
  // true ise tek engel dolu kotadır.
  quotaOnly: boolean;
}

const confirmationLifetimeMs = 60 * 60 * 1000;
const forbiddenEnv =
  /^(OPENAI_.+|ANTHROPIC_.+|CODEX_(API_KEY|ACCESS_TOKEN|HOME)|CLAUDE_CONFIG_DIR|CLAUDE_CODE_(OAUTH_.+|USE_.+)|AWS_BEARER_TOKEN_BEDROCK)$/i;
const childEnv = new Set(
  [
    "SystemRoot", "SystemDrive", "windir", "ComSpec", "PATHEXT", "TEMP", "TMP", "USERPROFILE", "USERNAME",
    "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA", "ProgramData", "ProgramFiles",
  ].map((name) => name.toUpperCase()),
);

export function findForbiddenEnv(env: NodeJS.ProcessEnv): string[] {
  return Object.keys(env).filter((name) => env[name] && forbiddenEnv.test(name)).sort();
}

export function createChildEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(env)) {
    if (value && childEnv.has(name.toUpperCase())) result[name] = value;
  }
  const root = env.SystemRoot ?? "C:\\Windows";
  result.PATH = `${root}\\System32;${root}`;
  return result;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function commonReasons(
  provider: Provider,
  plan: unknown,
  env: NodeJS.ProcessEnv,
  confirmation: OwnerConfirmation | undefined,
  now: number,
): string[] {
  const reasons = findForbiddenEnv(env).map((name) => `Ortamda izin verilmeyen değişken var: ${name}`);
  if (typeof plan !== "string" || !plan) reasons.push("Abonelik planı doğrulanamadı.");
  if (!confirmation || confirmation.provider !== provider || !confirmation.paidUsageOff) {
    reasons.push("Ek kredi ve otomatik yüklemenin kapalı olduğu teyit edilmedi.");
    return reasons;
  }
  const age = now - confirmation.confirmedAt;
  if (!(age >= 0 && age <= confirmationLifetimeMs)) reasons.push("Hesap teyidinin süresi doldu.");
  if (confirmation.plan !== plan) reasons.push("Bildirilen plan, teyit edilen planla eşleşmiyor.");
  return reasons;
}

const verdict = (reasons: string[], quotaReason?: string): Verdict => ({
  allowed: reasons.length === 0 && !quotaReason,
  reasons: quotaReason ? [...reasons, quotaReason] : reasons,
  quotaOnly: reasons.length === 0 && quotaReason !== undefined,
});

export function evaluateClaude(
  statusInput: unknown,
  env: NodeJS.ProcessEnv,
  confirmation?: OwnerConfirmation,
  now = Date.now(),
): Verdict {
  const status = record(statusInput);
  const reasons = commonReasons("claude", status.subscriptionType, env, confirmation, now);
  if (status.loggedIn !== true) reasons.push("Claude oturumu açık değil.");
  if (status.authMethod !== "claude.ai" || status.apiProvider !== "firstParty") {
    reasons.push("Claude girişi resmî abonelik girişi değil.");
  }
  // İstemci, API anahtarı kullanacağı zaman da authMethod alanında claude.ai bildiriyor.
  if (status.apiKeySource) reasons.push("Claude bir API anahtarı kullanacak.");
  return verdict(reasons);
}

// App Server sözleşmesi: null durum bilinmiyor demektir, yüzde veya saatten sonuç çıkarılmaz.
export function readCodexQuotaState(limitsInput: unknown): "open" | "exhausted" | "unknown" {
  const usage = record(limitsInput);
  if (usage.ordinaryUsageAllowed === false || record(usage.rateLimits).rateLimitReachedType) return "exhausted";
  return usage.ordinaryUsageAllowed === true ? "open" : "unknown";
}

export function evaluateCodex(
  accountInput: unknown,
  limitsInput: unknown,
  env: NodeJS.ProcessEnv,
  confirmation?: OwnerConfirmation,
  now = Date.now(),
): Verdict {
  const account = record(accountInput);
  const usage = record(limitsInput);
  const limits = record(usage.rateLimits);
  const credits = record(limits.credits);
  const reasons = commonReasons("codex", account.planType, env, confirmation, now);
  if (account.type !== "chatgpt") reasons.push("Codex girişi ChatGPT abonelik girişi değil.");
  if (credits.hasCredits !== false || credits.unlimited !== false) {
    reasons.push("Codex hesabında kredi bulunmadığı doğrulanamadı.");
  }
  const state = readCodexQuotaState(limitsInput);
  if (state === "unknown") reasons.push("Codex kota durumu okunamadı.");
  return verdict(reasons, state === "exhausted" ? "Codex abonelik kotası dolu." : undefined);
}
