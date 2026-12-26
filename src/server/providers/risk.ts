type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

export interface LimitEvent {
  exhausted: boolean;
  // Belgelerde birimi yazmıyor. Saniye veya milisaniye olabilir, burada milisaniyeye çevrilir.
  resetsAt: number | null;
}

export function toMilliseconds(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return value < 100_000_000_000 ? value * 1000 : value;
}

export function readLimitEvent(event: unknown): LimitEvent | null {
  if (!isObject(event) || event.type !== "rate_limit_event" || !isObject(event.rate_limit_info)) return null;
  const info = event.rate_limit_info;
  return { exhausted: info.status === "rejected" || info.errorCode === "credits_required", resetsAt: toMilliseconds(info.resetsAt) };
}

// Araçsız abonelik profilinden sapmayı veya ücretli kullanım belirtisini açıklar. Sorun yoksa null döner.
// overageStatus ve isUsingOverage belgelenmemiştir, görülürse yalnızca durdurma yönünde kullanılır.
export function findClaudeRisk(event: unknown): string | null {
  if (!isObject(event)) return null;
  if (event.fast_mode_state !== undefined && event.fast_mode_state !== "off") return "Claude hızlı modu açık. Bu mod kullanım kredisi harcar.";
  if (event.type === "system" && event.subtype === "init") {
    if (!Array.isArray(event.tools) || event.tools.some((tool) => tool !== "StructuredOutput")) return "Claude araçsız profilde başlamadı.";
    if (Array.isArray(event.mcp_servers) && event.mcp_servers.length > 0) return "Claude harici bir araç sunucusuyla başladı.";
    if (event.apiKeySource !== undefined && event.apiKeySource !== "none" && event.apiKeySource !== "oauth") return "Claude bir API anahtarıyla başladı.";
  }
  if (event.type === "rate_limit_event" && isObject(event.rate_limit_info)) {
    const info = event.rate_limit_info;
    if (info.isUsingOverage === true) return "Claude ücretli ek kullanıma geçti.";
    if (info.overageEnabled === true || info.overageStatus === "allowed" || info.overageStatus === "allowed_warning") {
      return "Claude hesabında kullanım kredileri açık görünüyor.";
    }
  }
  return null;
}

const codexTextItems = ["agent_message", "reasoning", "error"];

// Araçlar kapalı olduğu için Codex yalnızca metin olayı üretmelidir. Tanınmayan öğe araç sayılır.
export function findCodexRisk(event: unknown): string | null {
  if (!isObject(event) || typeof event.type !== "string" || !event.type.startsWith("item.")) return null;
  const kind = isObject(event.item) ? event.item.type : undefined;
  return codexTextItems.includes(String(kind)) ? null : "Codex araçsız profilde araç kullanmaya başladı.";
}

// Parça parça gelen çıktıyı satırlara böler ve her JSON satırını bir kez iletir.
export function createLineReader(onEvent: (event: unknown) => void) {
  let rest = "";
  return (chunk: string) => {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop()!;
    for (const line of lines) {
      try {
        onEvent(JSON.parse(line));
      } catch {
        // Bozuk satırı sonuç ayrıştırıcısı değerlendirir.
      }
    }
  };
}
