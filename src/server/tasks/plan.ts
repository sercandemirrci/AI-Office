import type { ToolOffer } from "../mcp/connections.ts";
import type { Agent } from "../office/agents.ts";
import type { PlanStep } from "../providers/outputs.ts";
import { normalizeScope } from "./scope.ts";

export const plannerId = "genel-mudur";
export const maxPlanSteps = 6;
const maxStepMinutes = 5;
const maxTotalMinutes = 20;

export type PlanCheck = { ok: true; scopes: string[][] } | { ok: false; reason: string };

const invalid = (reason: string): PlanCheck => ({ ok: false, reason: `Plan geçersiz: ${reason}` });

// Dal yetkisi olmayan rol proje dosyasına yazmaz. Belirsiz kapsam projenin tamamını kilitler.
export function resolveScopes(agent: Pick<Agent, "permissions">, writes: string[] | null): string[] | null {
  if (writes === null) return agent.permissions.includes("dal") ? [""] : [];
  if (writes.length > 0 && !agent.permissions.includes("dal")) return null;
  const scopes = writes.map(normalizeScope);
  return scopes.includes(null) ? null : [...new Set(scopes as string[])];
}

export function hasCycle(steps: Pick<PlanStep, "id" | "bagimliliklar">[]): boolean {
  const done = new Set<string>();
  while (done.size < steps.length) {
    const ready = steps.filter((step) => !done.has(step.id) && step.bagimliliklar.every((id) => done.has(id)));
    if (ready.length === 0) return true;
    ready.forEach((step) => done.add(step.id));
  }
  return false;
}

// Plan, onu üreten modelden bağımsız olarak doğrulanır.
export function checkPlan(steps: PlanStep[], agents: Agent[]): PlanCheck {
  if (steps.length === 0) return invalid("adım yok.");
  if (steps.length > maxPlanSteps) return invalid(`en fazla ${maxPlanSteps} adım olabilir.`);
  const ids = new Set(steps.map((step) => step.id));
  if (ids.size !== steps.length) return invalid("adım kimlikleri yineleniyor.");
  const scopes: string[][] = [];
  for (const step of steps) {
    if (!/^[a-z0-9-]{1,32}$/.test(step.id) || step.id === "plan") return invalid("adım kimliği uygun değil.");
    if (!step.amac.trim() || !step.kabul.trim()) return invalid(`${step.id} adımının amacı veya kabul koşulu boş.`);
    if (step.amac.length > 2_000 || step.kabul.length > 2_000) return invalid(`${step.id} adımı çok uzun.`);
    const agent = agents.find((item) => item.id === step.rol);
    if (!agent || agent.status !== "active") return invalid(`${step.id} adımının rolü etkin değil veya bulunamadı.`);
    if (agent.id === plannerId) return invalid("Genel Müdür uzman adımı üstlenemez.");
    if (step.yetkiler.some((item) => !(agent.permissions as string[]).includes(item))) {
      return invalid(`${step.id} adımı rolün sahip olmadığı bir yetki istiyor.`);
    }
    if (step.sure_dk < 1 || step.sure_dk > maxStepMinutes) return invalid(`${step.id} adımının süresi sınır dışında.`);
    if (step.bagimliliklar.some((id) => !ids.has(id))) return invalid(`${step.id} bilinmeyen bir adıma bağlı.`);
    if (new Set(step.bagimliliklar).size !== step.bagimliliklar.length) return invalid(`${step.id} bağımlılığı yineliyor.`);
    const resolved = resolveScopes(agent, step.yazma_alani);
    if (!resolved) return invalid(`${step.id} adımının yazma alanına izin verilmiyor.`);
    scopes.push(resolved);
  }
  if (steps.reduce((total, step) => total + step.sure_dk, 0) > maxTotalMinutes) {
    return invalid(`toplam süre ${maxTotalMinutes} dakikayı aşıyor.`);
  }
  if (hasCycle(steps)) return invalid("adımlar arasında döngü var.");
  return { ok: true, scopes };
}

export function planInstruction(agents: Agent[], connected: (agentId: string) => Pick<ToolOffer, "name" | "when">[] = () => []): string {
  const uses = new Map<string, string | null>();
  const catalog = agents
    .filter((item) => item.status === "active" && item.id !== plannerId)
    .map((item) => {
      const offers = connected(item.id);
      offers.forEach((tool) => uses.set(tool.name, tool.when));
      const tools = [...new Set(offers.map((tool) => tool.name))];
      return `- ${item.id}: ${item.name}, ${item.expertise}. Yetkiler: ${item.permissions.join(", ") || "yok"}${tools.length > 0 ? `. Bağlı araçlar: ${tools.join(", ")}` : ""}`;
    });
  return [
    "İsteği en az sayıda uygun uzmanla planla. Tek adım yetiyorsa tek adım ver. Farklı uzmanlık isteyen parçalar varsa her birini kendi uzmanına ver.",
    "amac alanı, uzmanın göreceği görev tarifidir. Ne üretileceğini, kimin için olduğunu, biçimini, uzunluğunu ve kullanıcının verdiği bütün kısıtları (ad, fiyat, renk, dil) eksiksiz yaz. kabul alanı, evet veya hayır diye denetlenebilen somut koşullardan oluşur.",
    `En fazla ${maxPlanSteps} adım, adım başına 1-${maxStepMinutes} dakika ve toplam ${maxTotalMinutes} dakika kullan.`,
    "Adım kimliği küçük harf, rakam ve tireden oluşur. Rol alanına yalnızca aşağıdaki kimlikleri yaz.",
    "Öncelik 1 yüksek, 2 normal, 3 düşüktür. Yazma alanı proje köküne göreli yollardır, yalnızca dal yetkisi olan role verilir.",
    "Hedef belirsiz veya çelişkiliyse adımları boş bırak ve soru alanına tek bir netleştirme sorusu yaz. Aksi hâlde soru null olsun.",
    "Uzmanlar ZIP için metin dosyaları üretebilir. Yerel JavaScript hesabı veya testi için test yetkili ajan seç ve adımın yetkilerine test ekle. İşletim sistemi komutu, bilgisayardaki dosyalara doğrudan erişim ve internet gerektiren adım planlama. Tek istisna, rolün karşısında yazan bağlı araçlardır.",
    uses.size > 0 && "Araç eşleme: Teslim bir aracın “ne zaman” satırına uyuyorsa o aracı olan rolü seç ve amac alanında aracı adıyla iste. Uymuyorsa araç isteme. Aynı araştırmayı iki role yaptırma, sonucu bağımlılıkla aktar.",
    "Sonraki adım, bağlı olduğu adımların çıktısını görür. Son adımın çıktısı kullanıcının istediği sonucun tamamı olmalıdır.",
    "Yüksek etkili adımda inceleme alanını true yap.",
    `Roller:\n${catalog.join("\n")}`,
    uses.size > 0 && `Araçlar ne zaman kullanılır:\n${[...uses].map(([name, when]) => `- ${name}: ${when ?? "Kullanıcı adıyla istediğinde."}`).join("\n")}`,
  ].filter(Boolean).join("\n");
}
