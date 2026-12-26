import { setTimeout as wait } from "node:timers/promises";
import { diagramTool, imagePreset, imageTool, sceneTool } from "../mcp/presets.ts";
import { guestCue, leadCue, otherCue } from "../projects/speakers.ts";
import { toolless, type AdapterRequest, type AdapterResult, type ProviderAdapter } from "./adapter.ts";
import type { OutputMap, PlanStep } from "./outputs.ts";

export const demoScenarios = ["basarili", "coklu", "belirsiz", "ret", "gecici", "hata", "kota", "yavas"] as const;
export type DemoScenario = (typeof demoScenarios)[number];

const keywords: [RegExp, string][] = [
  [/arayüz|ekran|sayfa/i, "frontend-developer"],
  [/servis|sunucu|api/i, "backend-developer"],
  [/güvenlik|yetki/i, "security-engineer"],
  [/rakip/i, "rakip-analisti"],
  [/arama|seo/i, "seo-uzmani"],
  [/içerik|yazı|metin/i, "icerik-ureticisi"],
];

// Demo, isteğin türüne uyan aracı seçer. Girdiler sabittir.
const demoTools: [RegExp, string, object][] = [
  [/\b3d\b|blender/i, `blender/${sceneTool}`, { title: "Demo küre", objects: [{ name: "küre", type: "sphere" }] }],
  [/şema|diyagram/i, `drawio/${diagramTool}`, { mermaid: "flowchart LR\n A[İstek] --> B[Teslim]" }],
  [/görsel|afiş|illüstrasyon|fotoğraf/i, `${imagePreset}/${imageTool}`, { prompt: "A calm sunset over green hills, flat illustration" }],
];

const planStep = (id: string, rol: string, amac: string, bagimliliklar: string[] = []): PlanStep => ({
  id, rol, amac, kabul: "Kısa ve anlaşılır bir demo raporu hazırlanır.", zorluk: "kolay", oncelik: 2,
  bagimliliklar, sure_dk: 2, yetkiler: [], yazma_alani: [], inceleme: false,
});

function demoPlan(scenario: DemoScenario, task: string, attempt: number): OutputMap["plan"] {
  if (scenario === "belirsiz" && attempt === 1) return { soru: "Hedef kitle kim?", adimlar: [] };
  if (scenario === "coklu") {
    return {
      soru: null,
      adimlar: [
        planStep("ihtiyac", "is-analisti", "İhtiyacı ve kabul koşullarını yaz."),
        planStep("tasarim", "ui-ux-designer", "Kullanıcı akışını tasarla.", ["ihtiyac"]),
        planStep("servis", "backend-developer", "Servis yaklaşımını hazırla.", ["ihtiyac"]),
        planStep("ozet", "icerik-ureticisi", "Sonuçları tek metinde birleştir.", ["tasarim", "servis"]),
      ],
    };
  }
  const role = keywords.find(([pattern]) => pattern.test(task))?.[1] ?? "proje-yoneticisi";
  return { soru: null, adimlar: [planStep("is", role, "İsteği tamamla.")] };
}

// Ağ, süreç veya hesap kullanmaz. Aynı girdi ve deneme sırası aynı olayları ve sonucu üretir.
// delayMs yalnızca panelde ilerlemenin izlenebilmesi içindir, sonucu değiştirmez.
export function createDemoAdapter(scenario: DemoScenario = "basarili", delayMs = 0): ProviderAdapter {
  return {
    name: "demo",
    model: "demo-1",
    async connect(provider) {
      return {
        provider, adapter: "demo", state: "ready", reasons: [], version: "demo-1", plan: null, account: null, quota: null,
        checkedAt: new Date().toISOString(), capabilities: toolless,
      };
    },
    async run(request: AdapterRequest): Promise<AdapterResult> {
      const finish = (status: AdapterResult["status"], data: unknown, detail: string | null, retryable = false) => {
        request.onEvent?.({ type: "finished", text: detail ?? "Demo adımı tamamlandı." });
        return { status, data, detail, usage: null, durationMs: 0, retryable, closed: true };
      };
      if (request.signal?.aborted) return finish("cancelled", null, "Görev durduruldu.");
      request.onEvent?.({ type: "started", text: `${request.role} demo görevini aldı.` });
      request.onEvent?.({ type: "message", text: "Sentetik veri hazırlanıyor." });

      if (request.output==="report" && request.task.startsWith("İstek:\nToplantı · ")) {
        if (delayMs) await wait(delayMs,undefined,{signal:request.signal}).catch(()=>{});
        if(request.signal?.aborted) return finish("cancelled",null,"Görev durduruldu.");
        const question=request.task.split("\n")[2]?.slice(0,90);
        const chat=(text: string)=>finish("completed",{ozet:text},null);
        if(request.task.includes(leadCue)) return chat("Demo · "+(request.role==="Genel Müdür"
          ? "Önce hedefi netleştirelim, sonra küçük bir denemeyle başlayalım. Sırayı @Proje Yöneticisi anlatsın."
          : "Bu benim alanım. "+question+" için iki seçeneği küçük bir denemeyle karşılaştırırdım."));
        if(request.task.includes(guestCue)) return chat("Demo · Söz için teşekkürler. İlk adımı bir günlük bir denemeyle sınırlar, sonucu ertesi gün birlikte okurdum.");
        // Üçüncü konuşmacının ekleyecek yeni bir şeyi yoktur.
        if(request.task.includes(otherCue)) return chat(request.task.includes("]\nDemo · Ekleyeyim") ? "PAS" : "Demo · Ekleyeyim: "+request.role+" gözüyle bakınca denemeye ölçülebilir bir başarı koşulu koymak gerekir.");
        const summary=request.role==="Genel Müdür";
        const vote=request.task.includes("OY:") ? "OY: 1\n" : "";
        const message=summary?"Önerileri küçük bir denemeyle sınayalım. Sorumlu ve kabul ölçütü belirleyelim.":
          request.role+" olarak önce "+request.task.split("\n")[2]?.slice(0,90)+" için iki seçenek karşılaştırmayı öneriyorum.";
        return finish("completed",{ozet:"Demo · "+message+"\n"+vote},null);
      }

      if (request.onDraft && request.output === "report" && request.role === "Frontend Developer" && (request.previousDraft || /arayüz|html|sayfa|site/i.test(request.task))
          && (scenario === "basarili" || scenario === "yavas")) {
        const title = request.task.split("\n")[1]?.slice(0, 72).replaceAll("&", "&amp;").replaceAll("<", "&lt;") ?? "Yeni sayfa";
        const previous = request.previousDraft?.trim();
        if (previous && /^(?:<!doctype html|<html|<main|<div|<section|<h1|~~~dosya )/i.test(previous)) {
          // Demo gerçek model çağırmaz. Elle düzenlenen taslak kullanıcıya geri gösterilir.
          request.onDraft(previous);
          if (delayMs) await wait(delayMs, undefined, { signal: request.signal }).catch(() => {});
          if (request.signal?.aborted) return finish("cancelled", null, "Görev durduruldu.");
          return finish("completed", { ozet: previous }, null);
        }
        const header = `<!doctype html><html lang="tr"><style>body{font:16px system-ui;background:#eaf3f5;color:#133d49;padding:7%}main{padding:6%;background:white;border-radius:20px}b{color:#327567}button{padding:12px 20px;color:white;background:#115568;border:none;border-radius:8px}</style><main><b>AI OFFICE · DEMO</b><h1>${title}</h1>`;
        const stages = [header, header + "<p>Örnek arayüz hazırlanıyor.</p>", header + "<p>Bu ekran örnek verilerle oluşturuldu.</p><button>Başla</button></main></html>"];
        for (const stage of stages) {
          request.onDraft?.(stage);
          if (delayMs || scenario === "yavas") await wait(scenario === "yavas" ? 1800 : delayMs, undefined, { signal: request.signal }).catch(() => {});
          if (request.signal?.aborted) return finish("cancelled", null, "Görev durduruldu.");
        }
        return finish("completed", { ozet: stages.at(-1)! }, null);
      }

      if (delayMs > 0) {
        await wait(delayMs, undefined, { signal: request.signal }).catch(() => {});
        if (request.signal?.aborted) return finish("cancelled", null, "Görev durduruldu.");
      }
      if (request.output === "plan") return finish("completed", demoPlan(scenario, request.task, request.attempt), null);
      if (request.output === "review") {
        const rejected = scenario === "ret" && request.attempt === 1;
        const review: OutputMap["review"] = rejected
          ? { karar: "ret", gerekce: "Demo kontrolü bir düzeltme istedi." }
          : { karar: "kabul", gerekce: "Demo kontrolü çıktıyı uygun buldu." };
        return finish("completed", review, null);
      }
      if (scenario === "yavas") {
        const timeout = AbortSignal.timeout(request.timeoutMs);
        const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
        try {
          await wait(60_000, undefined, { signal });
        } catch {
          return request.signal?.aborted
            ? finish("cancelled", null, "Görev durduruldu.")
            : finish("timed_out", null, "Süre sınırı aşıldı.");
        }
      }
      if (scenario === "hata") return finish("failed", null, "Demo hatası oluşturuldu.");
      if (scenario === "gecici" && request.attempt === 1) return finish("failed", null, "Demo geçici hatası oluşturuldu.", true);
      if (scenario === "kota" && request.attempt === 1) return finish("waiting_quota", null, "Demo kota sınırı oluşturuldu.");
      // Bağlı aracı olan ajan, görsel veya araç isteyen görevde önce aracı ister.
      const wanted = demoTools.find(([pattern, id]) => pattern.test(request.task.split("\n\n")[0]!) && request.tools?.includes(id));
      if (wanted && !request.task.includes("Araç sonuçları")) {
        return finish("completed", { ozet: "Demo · İstenen teslim için bağlı araç gerekiyor.", baglanti: { arac: wanted[1], girdi: JSON.stringify(wanted[2]) } }, null);
      }
      const task = request.task.replace(/\s+/g, " ").trim().slice(0, 120);
      return finish("completed", { ozet: `Demo raporu. ${request.role} şu görevi sentetik veriyle tamamladı: ${task}` }, null);
    },
  };
}
