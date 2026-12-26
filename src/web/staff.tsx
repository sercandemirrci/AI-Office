import { useEffect, useMemo, useState } from "react";
import type { Agent } from "../server/office/agents.ts";
import type { Activity, Delivery } from "../server/tasks/report.ts";
import { useOffice } from "./context.ts";
import { agentStatusLabels, attention, statusLabels, type WorkStatus } from "./labels.ts";
import { lookOf } from "./office3d/places.ts";

// Ajanların anlık durumu. Ofis, genel bakış ve ajan listesi aynı kaydı gösterir.
export interface Desk {
  agent: Agent;
  activity: Activity | undefined;
  delivery: Delivery | undefined;
  state: string;
  // Renk ve hareket için ortak durum adı
  tone: string;
}

const deliveryMs = 10 * 60_000;

function deskOf(agent: Agent, activity: Activity | undefined, delivery: Delivery | undefined): Desk {
  if (agent.status !== "active") return { agent, activity: undefined, delivery: undefined, state: agentStatusLabels[agent.status], tone: "off" };
  if (activity) return { agent, activity, delivery, state: statusLabels[activity.status], tone: activity.status };
  if (delivery) return { agent, activity, delivery, state: delivery.status === "failed" ? "Hata aldı" : delivery.kind === "chat" ? "Yanıt verdi" : "Teslim etti", tone: delivery.status };
  return { agent, activity, delivery, state: "Boşta", tone: "idle" };
}

// Süresi dolan teslim bildirimi yeni bir kayıt gelmese de kaybolur.
function useRecent(deliveries: Delivery[] | undefined): Delivery[] {
  const [now, setNow] = useState(Date.now);
  const recent = useMemo(() => (deliveries ?? []).filter((item) => now - Date.parse(item.finishedAt) < deliveryMs), [deliveries, now]);
  useEffect(() => {
    if (recent.length === 0) return;
    const next = Math.min(...recent.map((item) => Date.parse(item.finishedAt))) + deliveryMs - Date.now();
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(1_000, next));
    return () => window.clearTimeout(timer);
  }, [recent]);
  return recent;
}

export function useDesks(agents: Agent[] | undefined, activity: Activity[] | undefined, deliveries: Delivery[] | undefined): Desk[] {
  const recent = useRecent(deliveries);
  return useMemo(() => (agents ?? []).map((agent) =>
    deskOf(agent, activity?.find((item) => item.agentId === agent.id), recent.find((item) => item.agentId === agent.id))), [agents, activity, recent]);
}

export const isWorking = (desk: Desk) => desk.activity?.status === "running" || desk.activity?.status === "reviewing";
export const isWaiting = (desk: Desk) => desk.activity !== undefined && attention.includes(desk.activity.status as WorkStatus);

// Portreler 3D karakterlerden üretilir, böylece ajan her ekranda aynı yüzle görünür.
const files = import.meta.glob<string>("./portre/*.webp", { eager: true, query: "?no-inline", import: "default" });
const portraits = new Map(Object.entries(files).map(([path, url]) => [path.slice("./portre/".length, -".webp".length), url]));
const portraitOf = (id: string) => portraits.get(lookOf(id, (name) => portraits.has(name)));

// Süs amaçlıdır. Ad ve durum her zaman yanında metin olarak yazar.
export function Avatar({ id, tone }: { id: string; tone?: string }) {
  const { agents } = useOffice();
  return (
    <span className="avatar" data-room={agents.find((agent) => agent.id === id)?.departmentId} data-status={tone} aria-hidden="true">
      <img src={portraitOf(id)} alt="" width={144} height={144} decoding="async" draggable={false} />
    </span>
  );
}
