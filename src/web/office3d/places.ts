import type { Agent, Department } from "../../server/office/agents.ts";
import type { StepStatus } from "../../server/tasks/engine.ts";
import plan from "./layout.json" with { type: "json" };

// Bu dosya sahneden bağımsızdır: kim nerede oturur, hangi durumda nereye gider ve hangi yoldan yürür.

export type Point = [x: number, z: number];

export interface Seat {
  id: string;
  room: string;
  at: Point;
  face: number;
  side: number;
  agent?: string;
  meeting?: boolean;
  // Sandalyeye yandan değil bu noktadan oturulur.
  stand?: Point;
}

// Boştaki ajanların kısa molada gittiği yerler. via, noktayı en yakın yürüme çizgisine bağlar.
export interface Spot extends Seat {
  kind: "kahve" | "sohbet" | "pano" | "kanepe";
  clip: SpotClip;
  standing: boolean;
  via: Point[][];
  // Yalnızca bu odanın çalışanları gider.
  staff?: string;
  // Sohbetin karşı tarafı
  pair?: string;
}
export type SpotClip = "kahve" | "anlat" | "dinle" | "bak" | "dinlen";

const standing = { room: "ortak", side: 0, standing: true } as const;
const board = { ...standing, kind: "pano", clip: "bak" } as const;
const sofa = { room: "ortak", side: 0, standing: false, kind: "kanepe", clip: "dinlen", face: 0 } as const;
export const spots: Spot[] = [
  { ...standing, id: "mola-kahve-1", kind: "kahve", clip: "kahve", at: [15.8, 7.28], face: 0, via: [[[15.8, 6.4]]] },
  { ...standing, id: "mola-kahve-2", kind: "kahve", clip: "kahve", at: [17.2, 7.28], face: 0, via: [[[17.2, 6.4]]] },
  { ...standing, id: "mola-mutfak", kind: "kahve", clip: "kahve", at: [0.92, 7.7], face: -90, via: [[[1.2, 7.7]]] },
  { ...standing, id: "mola-sohbet-1a", kind: "sohbet", clip: "anlat", at: [14.4, 7.58], face: 0, via: [[[14.4, 6.4]]], pair: "mola-sohbet-1b" },
  { ...standing, id: "mola-sohbet-1b", kind: "sohbet", clip: "dinle", at: [14.4, 8.46], face: 180, via: [[[14.4, 9.6]]], pair: "mola-sohbet-1a" },
  { ...standing, id: "mola-sohbet-2a", kind: "sohbet", clip: "anlat", at: [22.1, 7.5], face: 0, via: [[[22.1, 6.4]]], pair: "mola-sohbet-2b" },
  { ...standing, id: "mola-sohbet-2b", kind: "sohbet", clip: "dinle", at: [22.1, 8.38], face: 180, via: [[[22.1, 9.6]]], pair: "mola-sohbet-2a" },
  { ...sofa, id: "mola-kanepe-1", at: [9.86, 7.45], stand: [9.86, 7.86], via: [[[9.1, 7.86], [9.1, 6.4]]] },
  { ...sofa, id: "mola-kanepe-2", at: [10.94, 7.45], stand: [10.94, 7.86], via: [[[11.72, 7.86], [11.72, 6.4]]] },
  { ...board, id: "mola-pano-yazilim-1", room: "yazilim", staff: "yazilim", at: [4.1, 0.6], face: 180, via: [[[4.1, 0.95]]] },
  { ...board, id: "mola-pano-yazilim-2", room: "yazilim", staff: "yazilim", at: [8.62, 0.6], face: 180, via: [[[8.62, 0.95]]] },
  { ...board, id: "mola-pano-yonetim", room: "yonetim", staff: "yonetim", at: [19.3, 0.6], face: 180, via: [[[19.3, 0.95]]] },
  { ...board, id: "mola-pano-tasarim", room: "tasarim", staff: "tasarim", at: [0.86, 12.5], face: -90, via: [[[1.2, 12.5]]] },
  { ...board, id: "mola-cekim", room: "pazarlama", staff: "pazarlama", at: [22.5, 14.25], face: 180, via: [[[22.5, 15.35], [21.5, 15.35]]] },
];

export const seats = plan.seats as unknown as Seat[];
export const rooms = plan.rooms as unknown as { id: string; area: [number, number, number, number]; name: string; sign: Point }[];
export const size = plan.size as Point;
const lanes = plan.lanes as unknown as [Point, Point][];

const seatById = new Map(seats.map((seat) => [seat.id, seat]));
export const seatOf = (id: string): Seat => seatById.get(id)!;

const known = new Set(rooms.map((room) => room.id));
const managerRoom = "mudur";
const commonRoom = "ortak";

// Kurulu rollerin masası sabittir. Taşınan veya yeni eklenen ajan kendi odasında, oda doluysa ortak alanda boş masa alır.
export function assignDesks(agents: Agent[]): Map<string, string> {
  const desks = seats.filter((seat) => !seat.meeting);
  const taken = new Set<string>();
  const result = new Map<string, string>();
  const give = (agent: Agent, seat: Seat | undefined) => {
    if (!seat) return false;
    taken.add(seat.id);
    result.set(agent.id, seat.id);
    return true;
  };
  const staff = agents.filter((agent) => agent.status !== "archived");
  const rest = staff.filter((agent) => {
    const own = desks.find((seat) => seat.agent === agent.id);
    return !(own && (own.room === managerRoom || own.room === agent.departmentId) && give(agent, own));
  });
  for (const agent of rest) {
    const room = known.has(agent.departmentId) ? agent.departmentId : commonRoom;
    const free = (id: string) => desks.find((seat) => seat.room === id && !taken.has(seat.id) && !seat.agent) ?? desks.find((seat) => seat.room === id && !taken.has(seat.id));
    give(agent, free(room) ?? free(commonRoom) ?? desks.find((seat) => seat.room !== managerRoom && !taken.has(seat.id)));
  }
  return result;
}

export const roomName = (id: string, departments: Department[]) =>
  departments.find((item) => item.id === id && item.status === "active")?.name ?? rooms.find((room) => room.id === id)?.name ?? id;

export type Clip = "bosta" | "calis" | "bekle" | "cagir" | "incele";

export interface Aim {
  // null: kendi masası
  room: "kontrol" | null;
  clip: Clip;
}

// Karakterin yeri ve hareketi yalnızca görev kaydındaki durumdan çıkar.
export function aimOf(status: StepStatus | undefined): Aim {
  switch (status) {
    case "running": return { room: null, clip: "calis" };
    case "reviewing": return { room: "kontrol", clip: "incele" };
    // Görüşme odası yalnızca toplantı içindir. Seni bekleyen ajan kendi masasından seslenir.
    case "waiting_user":
    case "waiting_connection": return { room: null, clip: "cagir" };
    case "queued":
    case "waiting":
    case "waiting_quota":
    case "interrupted":
    case "blocked": return { room: null, clip: "bekle" };
    default: return { room: null, clip: "bosta" };
  }
}

const turned = (seat: Seat, side: number, back: number): Point => {
  const a = (seat.face * Math.PI) / 180;
  // Yüz yönü (sin, cos), sağa doğru yön (cos, -sin)
  return [seat.at[0] + side * Math.cos(a) - back * Math.sin(a), seat.at[1] - side * Math.sin(a) - back * Math.cos(a)];
};

const besideChair = 0.62;
// Karakter sandalyenin yanındaki bu noktada durur, oradan oturur.
export const standPoint = (seat: Seat): Point => seat.stand ?? turned(seat, seat.side * besideChair, 0);

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const key = ([x, z]: Point) => `${x.toFixed(3)},${z.toFixed(3)}`;
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Koridor çizgileri eksenlere paraleldir. Kesişimler ve sandalye yanındaki noktaların izdüşümleri düğüm olur.
// Dört koltuktan sonra masanın iki yanında ve uçlarında ayakta durulur.
export const gathering: Seat[] = seats.filter(s=>s.room==="gorusme" && s.meeting);
const standingGuests:Spot[]=[];
function guest(x:number,z:number,via:Point[]){
  const place:Spot={id:"davet-"+standingGuests.length,room:"gorusme",kind:"sohbet",side:0,
    clip:standingGuests.length%5===0?"anlat":"dinle",at:[x,z],stand:[x,z],meeting:true,standing:true,
    face:Math.atan2(13.3-x,13.25-z)*180/Math.PI,via:[via]};
  standingGuests.push(place);
  gathering.push(place);
}
for(const z of [12.05,12.7,13.35,14,14.65])for(const x of [11.56,15.04])guest(x,z,[[x<13?11.65:14.9,z]]);
for(const x of [11.75,12.37,13,13.63,14.26,14.89]){
  guest(x,11.25,[[x,11.2]]);
  const edge=x<13.3?11.65:14.9;
  guest(x,15.43,[[edge,15.43],[edge,14.9]]);
}
for(const x of [12.1,12.82,13.54,14.26])guest(x,10.63,[[x,11.2]]);

function buildGraph() {
  const points = new Map<string, Point>();
  const links = new Map<string, Map<string, number>>();
  const add = (point: Point) => {
    const id = key(point);
    if (!points.has(id)) {
      points.set(id, point);
      links.set(id, new Map());
    }
    return id;
  };
  const join = (a: Point, b: Point) => {
    const [from, to] = [add(a), add(b)];
    if (from === to) return;
    links.get(from)!.set(to, distance(a, b));
    links.get(to)!.set(from, distance(a, b));
  };
  const on = lanes.map(([a, b]) => [a, b]);
  const across = ([a, b]: [Point, Point]) => near(a[1], b[1]); // Doğu-batı yönünde
  const within = (value: number, a: number, b: number) => value >= Math.min(a, b) - 1e-6 && value <= Math.max(a, b) + 1e-6;
  lanes.forEach((lane, i) => {
    lanes.forEach((other) => {
      if (across(lane) && !across(other)) {
        const cross: Point = [other[0][0], lane[0][1]];
        if (within(cross[0], lane[0][0], lane[1][0]) && within(cross[1], other[0][1], other[1][1])) {
          on[i]!.push(cross);
          on[lanes.indexOf(other)]!.push(cross);
        }
      }
    });
  });
  for (const seat of seats) {
    const stand = standPoint(seat);
    // En yakın koridor çizgisine dik inilir.
    let best: { lane: number; point: Point; length: number } | undefined;
    lanes.forEach((lane, i) => {
      const [a, b] = lane;
      const point: Point = across(lane) ? [stand[0], a[1]] : [a[0], stand[1]];
      const inside = across(lane) ? within(point[0], a[0], b[0]) : within(point[1], a[1], b[1]);
      // Sandalyenin arkasına doğru gidilir, masanın üzerinden geçilmez.
      const behind = (point[0] - stand[0]) * -Math.sin((seat.face * Math.PI) / 180) + (point[1] - stand[1]) * -Math.cos((seat.face * Math.PI) / 180);
      if (inside && behind > 0.01 && (!best || distance(stand, point) < best.length)) best = { lane: i, point, length: distance(stand, point) };
    });
    if (!best) throw new Error(`Koridora ulaşmayan koltuk: ${seat.id}`);
    on[best.lane]!.push(best.point);
    join(stand, best.point);
  }
  // Mola yerleri kendi ara noktalarıyla bağlanır. Son ara nokta bir yürüme çizgisinin üzerindedir.
  for (const spot of [...spots,...standingGuests]) {
    for (const via of spot.via) {
      [standPoint(spot), ...via].forEach((point, k, line) => { if (k > 0) join(line[k - 1]!, point); });
      const end = via.at(-1)!;
      const at = lanes.findIndex((lane) => (across(lane) ? near(lane[0][1], end[1]) && within(end[0], lane[0][0], lane[1][0]) : near(lane[0][0], end[0]) && within(end[1], lane[0][1], lane[1][1])));
      if (at < 0) throw new Error(`Koridora ulaşmayan mola yeri: ${spot.id}`);
      on[at]!.push(end);
    }
  }
  lanes.forEach((lane, i) => {
    const axis = across(lane) ? 0 : 1;
    const sorted = on[i]!.sort((a, b) => a[axis] - b[axis]);
    for (let k = 1; k < sorted.length; k += 1) join(sorted[k - 1]!, sorted[k]!);
  });
  return { points, links };
}

const graph = buildGraph();

// En kısa yol. Düğüm sayısı küçük olduğu için sıralı liste yeterlidir.
export function route(from: Point, to: Point): Point[] {
  const nearest = (point: Point) => {
    let best = "";
    let length = Infinity;
    for (const [id, item] of graph.points) {
      const d = distance(item, point);
      if (d < length) [best, length] = [id, d];
    }
    return best;
  };
  const [start, goal] = [nearest(from), nearest(to)];
  const cost = new Map([[start, 0]]);
  const back = new Map<string, string>();
  const open = new Set([start]);
  while (open.size > 0) {
    let current = "";
    for (const id of open) if (!current || cost.get(id)! < cost.get(current)!) current = id;
    if (current === goal) break;
    open.delete(current);
    for (const [next, length] of graph.links.get(current)!) {
      const total = cost.get(current)! + length;
      if (total < (cost.get(next) ?? Infinity)) {
        cost.set(next, total);
        back.set(next, current);
        open.add(next);
      }
    }
  }
  if (start !== goal && !back.has(goal)) return [];
  const path = [goal];
  while (path[0] !== start) path.unshift(back.get(path[0]!)!);
  // Aynı doğrultudaki ara noktalar atılır.
  const points = path.map((id) => graph.points.get(id)!);
  return points.filter((point, i) => {
    const before = points[i - 1];
    const after = points[i + 1];
    return !before || !after || !((near(before[0], point[0]) && near(point[0], after[0])) || (near(before[1], point[1]) && near(point[1], after[1])));
  });
}

const variants = 4;
// Yeni ajanın görünüşü kimliğinden seçilir, böylece her açılışta aynı kalır.
export function lookOf(agentId: string, available: (name: string) => boolean): string {
  if (available(agentId)) return agentId;
  let hash = 0;
  for (const letter of agentId) hash = (hash * 31 + letter.charCodeAt(0)) >>> 0;
  return `yedek-${(hash % variants) + 1}`;
}
