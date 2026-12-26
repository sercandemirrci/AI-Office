import { readOutput, type OutputKind } from "./outputs.ts";
import { findCodexRisk, readLimitEvent } from "./risk.ts";

export interface ParsedResult {
  outcome: "ok" | "limit" | "error" | "unsafe";
  data?: unknown;
  // Yalnızca geçici altyapı hatasında true olur. Giriş, yetki, şema ve kota hatası yinelenmez.
  retryable?: boolean;
  resetsAt?: number | null;
  usage?: { input: number | null; output: number | null };
  detail?: string;
}

const transientPattern = /overloaded|temporarily unavailable|connection (error|reset|closed)|stream disconnected|ECONNRESET|ETIMEDOUT|\b50[234]\b|\b529\b/i;
const limitPattern = /usage limit|rate limit|limit reached|hit your .*limit|out of credits/i;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const count = (value: unknown) => (typeof value === "number" ? value : null);

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function failure(message: string): ParsedResult {
  if (limitPattern.test(message)) return { outcome: "limit", detail: "Abonelik limiti doldu. Görev beklemeli." };
  return transientPattern.test(message)
    ? { outcome: "error", detail: "Sağlayıcıya geçici olarak ulaşılamadı.", retryable: true }
    : { outcome: "error", detail: "İstemci hata bildirdi." };
}

export function parseClaudeResult(stdout: string, kind: OutputKind = "report"): ParsedResult {
  const events = stdout.split(/\r?\n/).filter((line) => line.trim()).map(parse);
  const limit = events.map(readLimitEvent).filter((item) => item?.exhausted).at(-1);
  const result = events.at(-1);
  if (!isObject(result) || result.type !== "result") return { outcome: "error", detail: "Claude sonucu okunamadı." };
  if (result.is_error !== false) {
    // 429 yalnızca limit olayı veya limit metniyle birlikte kota sayılır, geçici yoğunluk da 429 dönebilir.
    const failed = failure(String(result.result ?? ""));
    if (limit) return { outcome: "limit", detail: "Abonelik limiti doldu. Görev beklemeli.", resetsAt: limit.resetsAt };
    return failed;
  }
  const usage = isObject(result.usage) ? result.usage : {};
  const data = readOutput(kind, result.structured_output);
  if (!data) return { outcome: "error", detail: "Claude yanıtı şemaya uymuyor." };
  return { outcome: "ok", data, usage: { input: count(usage.input_tokens), output: count(usage.output_tokens) } };
}

export function parseCodexEvents(stdout: string, kind: OutputKind = "report"): ParsedResult {
  let message = "";
  let usage: Json | undefined;
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const event = parse(line);
    if (!isObject(event)) return { outcome: "error", detail: "Codex olay akışı okunamadı." };
    if (event.type === "turn.failed") {
      return failure(isObject(event.error) ? String(event.error.message ?? "") : "");
    }
    if (event.type === "turn.completed") usage = isObject(event.usage) ? event.usage : {};
    if (typeof event.type === "string" && event.type.startsWith("item.") && isObject(event.item)) {
      if (findCodexRisk(event)) return { outcome: "unsafe", detail: "Araçsız profilde araç olayı görüldü." };
      if (event.item.type === "agent_message") message = String(event.item.text ?? "");
    }
  }
  if (!usage) return { outcome: "error", detail: "Codex turu tamamlanmadı." };
  const data = readOutput(kind, parse(message));
  if (!data) return { outcome: "error", detail: "Codex yanıtı şemaya uymuyor." };
  return { outcome: "ok", data, usage: { input: count(usage.input_tokens), output: count(usage.output_tokens) } };
}
