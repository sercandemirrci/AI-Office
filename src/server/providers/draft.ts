import type { Provider } from "./policy.ts";

type RecordValue = Record<string, unknown>;
const record = (value: unknown): RecordValue =>
  value && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : {};

// Yalnızca raporun ozet dizesini göster. Düşünme, komut, araç kodu ve ham olaylar dışarı çıkmaz.
function summary(json: string): string | undefined {
  try {
    const value = record(JSON.parse(json)).ozet;
    return typeof value === "string" ? value : undefined;
  } catch {
    const prefix = /^\s*\{\s*"ozet"\s*:\s*"/.exec(json);
    if (!prefix) return;
    const start = prefix[0].length;
    for (let i = start; i < json.length; i++) {
      if (json[i] === "\\") {
        if (i + 1 === json.length || (json[i + 1] === "u" && i + 6 > json.length)) { json = json.slice(0, i); break; }
        i++;
      } else if (json[i] === '"') { json = json.slice(0, i); break; }
    }
    try { return JSON.parse('"' + json.slice(start) + '"') as string; }
    catch { return; }
  }
}

export function draftReader(provider: Provider, publish?: (text: string) => void) {
  let block: number | undefined;
  let buffer = "";
  let next = 0;
  return (input: unknown) => {
    if (!publish) return;
    const event = record(input);
    if (provider === "claude") {
      if (event.type !== "stream_event") return;
      const part = record(event.event);
      if (part.type === "content_block_start") {
        const tool = record(part.content_block);
        block = tool.type === "tool_use" && tool.name === "StructuredOutput" && typeof part.index === "number" ? part.index : undefined;
        buffer = "";
        return;
      }
      if (block === undefined || part.index !== block) return;
      const delta = record(part.delta);
      if (part.type === "content_block_delta" && delta.type === "input_json_delta" && typeof delta.partial_json === "string") {
        if (buffer.length + delta.partial_json.length > 1_000_000) { block = undefined; return; }
        buffer += delta.partial_json;
        if (Date.now() < next) return;
        next = Date.now() + 160;
      } else if (part.type === "content_block_stop") block = undefined;
      else return;
    } else {
      const item = record(event.item);
      if (event.type !== "item.updated" && event.type !== "item.completed") return;
      if (item.type !== "agent_message" || typeof item.text !== "string" || item.text.length > 1_000_000) return;
      buffer = item.text;
    }
    const draft = summary(buffer);
    if (draft) publish(draft);
  };
}
