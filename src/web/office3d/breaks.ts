import { spots, type Spot } from "./places.ts";

// Boştaki ajanların kısa molaları. Yalnızca görünüştür: görev kaydını, etiketi veya kotayı etkilemez.
// Aynı anda az kişi kalkar ve iş gelen ajan molasını hemen bırakır.

export interface Idler {
  id: string;
  room: string;
}

const most = 3; // Aynı anda masasından uzakta olan
const between = [7, 16] as const; // İki kalkış arası, saniye
const rest = [80, 170] as const; // Aynı ajanın yeniden kalkması için bekleme
const stays: Record<Spot["kind"], readonly [number, number]> = { kahve: [15, 24], sohbet: [14, 24], pano: [9, 15], kanepe: [18, 30] };
// Ofiste en sık görülen mola kahvedir.
const shares: Record<Spot["kind"], number> = { kahve: 4, pano: 3, sohbet: 3, kanepe: 2 };
const longestWalk = 45;

interface Break {
  spot: Spot;
  left: number;
  here: boolean;
  // Yola çıkıldığından beri geçen süre. Bir yere varılamazsa mola sonsuza dek sürmez.
  age: number;
}

export class Breaks {
  private readonly away = new Map<string, Break>();
  private readonly tired = new Map<string, number>();
  private readonly random: () => number;
  private wait: number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.wait = 3 + 5 * random();
  }

  private between([low, high]: readonly [number, number]) {
    return low + (high - low) * this.random();
  }

  spotOf(id: string): Spot | undefined {
    return this.away.get(id)?.spot;
  }

  clear() {
    this.away.clear();
    this.wait = this.between(between);
  }

  private end(id: string) {
    this.away.delete(id);
    this.tired.set(id, this.between(rest));
  }

  // idle: işi olmayan ajanlar. arrived: ajan mola yerine vardı mı?
  update(delta: number, idle: Idler[], arrived: (id: string) => boolean) {
    const free = new Set(idle.map((person) => person.id));
    for (const id of [...this.away.keys()]) if (!free.has(id)) this.end(id);
    for (const [id, left] of this.tired) {
      if (left <= delta) this.tired.delete(id);
      else this.tired.set(id, left - delta);
    }
    for (const [id, item] of [...this.away]) {
      item.age += delta;
      item.here ||= arrived(id);
      const partner = item.spot.pair && [...this.away.values()].find((other) => other.spot.id === item.spot.pair);
      // Sohbet iki kişi buluşunca başlar. Karşıdaki gittiyse öteki de kısa süre sonra döner.
      if (item.spot.pair && !partner) item.left = Math.min(item.left, 1.5);
      if (item.here && (!partner || partner.here)) item.left -= delta;
      if (item.left <= 0 || item.age > longestWalk + stays[item.spot.kind][1]) this.end(id);
    }
    this.wait -= delta;
    if (this.wait > 0) return;
    this.wait = this.between(between);
    this.start(idle);
  }

  private start(idle: Idler[]) {
    // Az kişi boştaysa daha az kişi kalkar, oda birden boşalmaz.
    const room = Math.min(most, Math.ceil(idle.length / 4)) - this.away.size;
    if (room <= 0) return;
    const ready = idle.filter((person) => !this.away.has(person.id) && !this.tired.has(person.id));
    const pick = <T,>(list: T[]): T | undefined => list[Math.floor(this.random() * list.length)];
    const first = pick(ready);
    if (!first) return;
    const taken = new Set([...this.away.values()].map((item) => item.spot.id));
    const partners = ready.filter((person) => person !== first);
    const open = spots.filter((spot) => !taken.has(spot.id) && (!spot.staff || spot.staff === first.room)
      && (!spot.pair || (room >= 2 && partners.length > 0 && !taken.has(spot.pair))));
    const kinds = [...new Set(open.map((spot) => spot.kind))];
    let ticket = this.random() * kinds.reduce((sum, kind) => sum + shares[kind], 0);
    const kind = kinds.find((name) => (ticket -= shares[name]) < 0) ?? kinds[0];
    const spot = pick(open.filter((item) => item.kind === kind));
    if (!spot) return;
    const left = this.between(stays[spot.kind]);
    this.away.set(first.id, { spot, left, here: false, age: 0 });
    if (spot.pair) this.away.set(pick(partners)!.id, { spot: spots.find((item) => item.id === spot.pair)!, left, here: false, age: 0 });
  }
}
