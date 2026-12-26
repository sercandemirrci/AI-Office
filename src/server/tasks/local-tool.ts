import { Worker } from "node:worker_threads";

// Sabit metin araçları yalnızca ajanın ürettiği metni işler.
export function formatTextTool(tool: string, text: string): string | undefined {
  if (tool === "json-bicimle") {
    try { return JSON.stringify(JSON.parse(text), null, 2); }
    catch { throw new Error("JSON biçimlendirme aracı geçersiz veri aldı."); }
  }
  if (tool === "metin-olc") {
    const words = text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
    return `Sözcük sayısı: ${words}\nKarakter sayısı: ${Array.from(text).length}`;
  }
  return undefined;
}

export function runLocalTool(code: string, input: string, signal: AbortSignal): Promise<string> {
  if (code.length > 64_000 || input.length > 1_000_000) throw new Error("Araç girdi sınırı aşıldı.");
  signal.throwIfAborted();
  const worker = new Worker(new URL(import.meta.url.endsWith(".ts") ? "./tool-worker.ts" : "./tool-worker.js", import.meta.url),
    { workerData: { code, input }, resourceLimits: { maxOldGenerationSizeMb: 48 } });
  return new Promise((resolve, reject) => {
    const stop = () => done(new Error("Araç durduruldu veya süre sınırına ulaştı."));
    const timer = setTimeout(stop, 2_000);
    let settled = false;
    function done(error?: Error, value?: string) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
      void worker.terminate();
      if (error) reject(error); else resolve(value!);
    }
    signal.addEventListener("abort", stop, { once: true });
    worker.once("message", value => typeof value === "string" ? done(undefined, value) : done(new Error("JavaScript testi veya hesaplama başarısız.")));
    worker.once("error", () => done(new Error("Yerel araç başlatılamadı.")));
    worker.once("exit", () => done(new Error("Yerel araç sonuç üretmedi.")));
  });
}
