import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { StepStatus } from "../../server/tasks/engine.ts";
import peopleUrl from "./assets/kisiler.glb?url";
import { Breaks } from "./breaks.ts";
import { lightAt, type Period } from "./building.ts";
import { gathering, aimOf, lookOf, route, seatOf, seats, standPoint, type Clip, type Point, type Seat, type Spot, type SpotClip } from "./places.ts";

// Karakterler görev kaydını izler. Hareket gecikebilir, etiket her zaman kayıttaki durumu gösterir.

export interface Person {
  meeting?: boolean;
  gatheringIndex?: number;
  id: string;
  desk: string;
  present: boolean;
  status: StepStatus | undefined;
  // Yeni teslim veya hata. Aynı kayıt için hareket bir kez oynar.
  delivery: { key: string; ok: boolean } | null;
}

type Gesture = "teslim" | "hata";
type Motion = Clip | Gesture | SpotClip | "ayakta" | "yuru" | "otur" | "gerin" | "oku";
const single: Motion[] = ["otur", "teslim", "hata", "gerin"];

const walkSpeed = 1.62; // Metre/saniye
const clipSpeed = 1.42; // Yürüme klibinin modellendiği hız
const sitSeconds = 0.9;
const minimumStay = 1.6; // Çok kısa süren durumlarda karakter hemen geri dönmez.
const keepRight = 0.17;
const hurry = 1.2; // İş bekleyen ajan molasından daha hızlı döner.
const stretchSeconds = 4.4;

let people: Promise<GLTF> | undefined;
export function loadPeople(): Promise<GLTF> {
  people ??= new GLTFLoader().loadAsync(peopleUrl).catch((error: unknown) => {
    people = undefined;
    throw error;
  });
  return people;
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const ease = (t: number) => t * t * (3 - 2 * t);
const between = (low: number, high: number) => low + (high - low) * Math.random();
const spotOf = (seat: Seat) => ("clip" in seat ? (seat as Spot) : undefined);
const turnTo = (from: number, to: number, amount: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * Math.min(1, amount);

// Yoldan geçenler ve çalışanlar aynı gövde, kıyafet ve iskelet dosyasını paylaşır.
export function dressPerson(gltf: GLTF, body: THREE.Group, id: string, shadows: boolean, withCup = false) {
  const look = lookOf(id, (name) => gltf.scene.getObjectByName(name) !== undefined);
  const source = gltf.scene.getObjectByName(look) as THREE.SkinnedMesh;
  const root = source.skeleton.bones[0]!;
  let top: THREE.Object3D = root;
  while (top.parent && (top.parent as THREE.Bone).isBone) top = top.parent;
  const bones = top.clone(true);
  body.add(bones);
  const material = (source.material as THREE.MeshStandardMaterial).clone();
  material.vertexColors = true;
  material.roughness = 0.72;
  material.metalness = 0;
  const skeletons = new Map<THREE.Skeleton, THREE.Skeleton>();
  const dress = (part: THREE.SkinnedMesh) => {
    const skeleton = skeletons.get(part.skeleton)
      ?? new THREE.Skeleton(part.skeleton.bones.map((bone) => bones.getObjectByName(bone.name) as THREE.Bone), part.skeleton.boneInverses);
    skeletons.set(part.skeleton, skeleton);
    const mesh = new THREE.SkinnedMesh(part.geometry, material);
    mesh.bind(skeleton, part.bindMatrix);
    mesh.frustumCulled = false;
    mesh.castShadow = shadows;
    mesh.raycast = () => {}; // Tıklama basit bir silindirle algılanır.
    body.add(mesh);
    return mesh;
  };
  dress(source);
  const mug = gltf.scene.getObjectByName("kupa") as THREE.SkinnedMesh | undefined;
  const cup = withCup && mug ? dress(mug) : undefined;
  if (cup) cup.visible = false;
  return {material, cup, dispose() {
    material.dispose();
    for (const skeleton of skeletons.values()) skeleton.dispose();
  }};
}

class Actor {
  private readonly release: () => void;
  readonly group = new THREE.Group();
  readonly material: THREE.MeshStandardMaterial;
  person: Person;
  // Rezerve edilen hedef koltuk ve şu an bulunduğu koltuk
  target: Seat;
  seat: Seat;
  private readonly body = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<Motion, THREE.AnimationAction>();
  private readonly phaseShift: number;
  private phase: "seated" | "rising" | "walking" | "sitting" | "standing" = "seated";
  private readonly mug: THREE.SkinnedMesh | undefined;
  // Masa başındaki küçük değişiklikler: yazmaya ara verip okuma, boşta gerinme
  private variant: "oku" | "gerin" | null = null;
  private change = between(4, 60);
  private playing: Motion | null = null;
  private progress = 0;
  private stayed = 0;
  private path: Point[] = [];
  private leg = 0;
  private walked = 0;
  private gesture = 0;
  private lastDelivery: string | null = null;
  private readonly offset = new THREE.Vector2();

  constructor(gltf: GLTF, person: Person, index: number, shadows: boolean) {
    this.person = person;
    this.seat = this.target = seatOf(person.desk);
    this.phaseShift = (index * 0.37) % 1;
    const rig = dressPerson(gltf, this.body, person.id, shadows, true);
    this.material = rig.material;
    this.mug = rig.cup;
    this.release = rig.dispose;
    this.group.add(this.body);
    this.mixer = new THREE.AnimationMixer(this.body);
    for (const clip of gltf.animations) {
      if (clip.name === "pedal") continue;
      const action = this.mixer.clipAction(clip);
      const name = clip.name as Motion;
      if (single.includes(name)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(name, action);
    }
    this.lastDelivery = person.delivery?.key ?? null;
  }

  get height() {
    return this.phase === "seated" ? 1.5 : 1.78;
  }

  get moving() {
    return this.phase !== "seated";
  }

  private play(name: Motion, fade = 0.35) {
    if (this.playing === name) return this.actions.get(name)!;
    const next = this.actions.get(name)!;
    next.reset();
    // Karakterler aynı anda aynı hareketi yapmasın diye döngüler farklı yerden başlar.
    if (!single.includes(name) && name !== "yuru") next.time = this.phaseShift * next.getClip().duration;
    next.setEffectiveTimeScale(name === "yuru" ? this.speed / clipSpeed : 1).setEffectiveWeight(1);
    const previous = this.playing && this.actions.get(this.playing);
    if (previous && fade > 0) next.crossFadeFrom(previous, fade, false);
    else previous?.stop();
    next.play();
    this.playing = name;
    if (this.mug) this.mug.visible = name === "kahve";
    return next;
  }

  private get speed() {
    return walkSpeed * (this.person.status ? hurry : 1);
  }

  // İşi olmayan ve yerinde olan ajan mola verebilir.
  get idle() {
    return !this.person.meeting && this.person.status === undefined && this.gesture <= 0;
  }

  get arrived() {
    return this.seat === this.target && (this.phase === "standing" || this.phase === "seated");
  }

  // Masa başında hep aynı hareket sürmesin diye arada kısa bir değişiklik yapılır.
  private seatedClip(clip: Clip, delta: number): Motion {
    const other = clip === "calis" ? "oku" : clip === "bosta" ? "gerin" : null;
    this.change -= delta;
    if (this.variant && this.variant !== other) {
      this.variant = null;
      this.change = between(6, 14);
    } else if (this.change <= 0) {
      if (this.variant || !other) this.variant = null;
      else this.variant = other;
      this.change = this.variant === "gerin" ? stretchSeconds : this.variant === "oku" ? between(5, 8) : clip === "calis" ? between(9, 18) : between(45, 130);
    }
    return this.variant ?? clip;
  }

  private stand(at: Point, heading: number) {
    this.group.position.set(at[0], 0, at[1]);
    this.group.rotation.y = heading;
  }

  // Hareketsiz görünümde ve ilk açılışta karakter doğrudan yerine oturur.
  settle() {
    this.seat = this.target;
    this.phase = spotOf(this.seat)?.standing ? "standing":"seated";
    this.stayed = minimumStay;
    this.gesture = 0;
    this.offset.set(0, 0);
    this.body.position.set(0, 0, 0);
    this.stand(this.seat.at, radians(this.seat.face));
    this.mixer.stopAllAction();
    this.playing = null;
    this.play(spotOf(this.seat)?.clip ?? aimOf(this.person.status).clip, 0);
    this.mixer.update(0);
  }

  assign(person: Person, target: Seat) {
    this.person = person;
    this.target = target;
    const key = person.delivery?.key ?? null;
    if (key && key !== this.lastDelivery) this.gesture = person.delivery!.ok ? 2.4 : 3;
    this.lastDelivery = key;
  }

  returnHome(person: Person) {
    this.assign(person, seatOf(person.desk));
    this.gesture = 0;
    this.stayed = minimumStay;
  }

  private leave() {
    this.phase = "rising";
    this.progress = 0;
    const action = this.play("otur", 0.25);
    action.paused = true;
    action.time = sitSeconds;
  }

  private setOff(from: Point) {
    this.path = [from, ...route(from, standPoint(this.target)).slice(1)];
    this.leg = 1;
    this.walked = 0;
  }

  update(delta: number) {
    const aim = aimOf(this.person.status);
    if (this.phase === "seated") {
      this.stayed += delta;
      if (this.target !== this.seat && this.stayed >= minimumStay && this.gesture <= 0) this.leave();
      else if (this.gesture > 0 && (aim.clip === "bosta" || this.target !== this.seat)) {
        this.play(this.person.delivery?.ok === false ? "hata" : "teslim", 0.2);
        this.gesture -= delta;
      } else {
        this.gesture = 0;
        this.play(spotOf(this.seat)?.clip ?? this.seatedClip(aim.clip, delta), 0.45);
      }
    } else if (this.phase === "standing") {
      if (this.target === this.seat) this.play(spotOf(this.seat)!.clip, 0.45);
      else {
        this.phase = "walking";
        this.setOff([this.group.position.x, this.group.position.z]);
        this.play("yuru", 0.25);
      }
    } else if (this.phase === "rising" || this.phase === "sitting") {
      const rising = this.phase === "rising";
      this.progress = Math.min(1, this.progress + delta / sitSeconds);
      const seated = ease(rising ? 1 - this.progress : this.progress);
      const beside = standPoint(this.seat);
      this.stand([beside[0] + (this.seat.at[0] - beside[0]) * seated, beside[1] + (this.seat.at[1] - beside[1]) * seated], radians(this.seat.face));
      this.actions.get("otur")!.time = (rising ? 1 - this.progress : this.progress) * sitSeconds;
      if (this.progress >= 1) {
        if (rising) {
          this.phase = "walking";
          this.setOff(beside);
          this.play("yuru", 0.2);
        } else {
          this.phase = "seated";
          this.stayed = 0;
          this.play(spotOf(this.seat)?.clip ?? aim.clip, 0.4);
        }
      }
    } else this.walk(delta);
    this.mixer.update(delta);
  }

  private walk(delta: number) {
    const goal = standPoint(this.target);
    const end = this.path.at(-1)!;
    if (Math.hypot(goal[0] - end[0], goal[1] - end[1]) > 0.01) {
      // Yoldayken durum değişirse bir sonraki köşeden yeni hedefe dönülür.
      const corner = this.path[this.leg] ?? end;
      this.path = [[this.group.position.x, this.group.position.z], corner, ...route(corner, goal).slice(1)];
      this.leg = 1;
    }
    const next = this.path[this.leg];
    const arrived = !next;
    let heading = radians(this.target.face);
    if (next) {
      const dx = next[0] - this.group.position.x;
      const dz = next[1] - this.group.position.z;
      const left = Math.hypot(dx, dz);
      const step = Math.min(left, this.speed * delta);
      if (left > 1e-4) {
        heading = Math.atan2(dx, dz);
        this.group.position.x += (dx / left) * step;
        this.group.position.z += (dz / left) * step;
      } else heading = this.group.rotation.y;
      this.walked += step;
      const last = this.leg === this.path.length - 1;
      if (left - step < (last ? 0.01 : 0.12)) this.leg += 1;
      // Karşılaşanlar çarpışmasın diye herkes koridorun sağından yürür.
      const drift = keepRight * Math.min(1, this.walked / 0.6, last ? left / 0.8 : 1);
      const blend = Math.min(1, delta * 6);
      this.offset.x += (-Math.cos(heading) * drift - this.offset.x) * blend;
      this.offset.y += (Math.sin(heading) * drift - this.offset.y) * blend;
    }
    this.group.rotation.y = turnTo(this.group.rotation.y, heading, delta * 9);
    if (arrived) {
      const off = Math.abs(turnTo(this.group.rotation.y, heading, 1) - this.group.rotation.y);
      this.play("ayakta", 0.2);
      this.offset.multiplyScalar(Math.max(0, 1 - delta * 8));
      if (off < 0.12) {
        this.offset.set(0, 0);
        this.seat = this.target;
        if (spotOf(this.seat)?.standing) {
          this.phase = "standing";
          this.body.position.set(0, 0, 0);
          return;
        }
        this.phase = "sitting";
        this.progress = 0;
        const action = this.play("otur", 0.2);
        action.paused = true;
        action.time = 0;
      }
    }
    // Kayma dünya eksenindedir, gövde ise dönmüş grubun içindedir.
    const angle = this.group.rotation.y;
    this.body.position.set(this.offset.x * Math.cos(angle) - this.offset.y * Math.sin(angle), 0, this.offset.x * Math.sin(angle) + this.offset.y * Math.cos(angle));
  }

  dispose() {
    this.mixer.stopAllAction();
    this.release();
  }
}

export class Crowd {
  readonly root = new THREE.Group();
  readonly actors = new Map<string, Actor>();
  // Ekranı yanan koltuklar ve dolu toplantı odaları
  readonly lit = new Set<string>();
  private readonly gltf: GLTF;
  private readonly shadows: boolean;
  private readonly breaks = new Breaks();
  private count = 0;
  private assembled = false;
  private returning = false;

  constructor(gltf: GLTF, shadows: boolean) {
    this.gltf = gltf;
    this.shadows = shadows;
  }

  sync(list: Person[], instant: boolean) {
    const assembled = list.some(person => person.gatheringIndex !== undefined);
    if (this.assembled && !assembled) {
      // Ekip yerleşmeden yeni bir mola veya otomatik oda ataması başlatma.
      this.returning = true;
      this.breaks.clear();
    }
    if (assembled) this.returning = false;
    this.assembled = assembled;
    if (instant) this.breaks.clear();
    const wanted = new Set(list.filter((person) => person.present).map((person) => person.id));
    for (const [id, actor] of this.actors) {
      if (wanted.has(id)) continue;
      actor.dispose();
      this.root.remove(actor.group);
      this.actors.delete(id);
    }
    const held = new Set<string>();
    const settling = new Set<Actor>();
    const pending: [Actor, Person, string][] = [];
    for (const person of list) {
      if (!person.present) continue;
      let actor = this.actors.get(person.id);
      if (!actor) {
        actor = new Actor(this.gltf, person, this.count, this.shadows);
        this.count += 1;
        this.actors.set(person.id, actor);
        this.root.add(actor.group);
        settling.add(actor);
      }
      if(person.gatheringIndex!==undefined && gathering[person.gatheringIndex]){
        const assigned=gathering[person.gatheringIndex];
        held.add(assigned.id);
        actor.assign(person,assigned);
        if(instant)settling.add(actor);
        continue;
      }
      if (this.returning) {
        actor.returnHome(person);
        if (instant) settling.add(actor);
        continue;
      }
      const room = person.meeting ? "gorusme" : aimOf(person.status).room;
      if (!room) actor.assign(person, (person.status === undefined && this.breaks.spotOf(person.id)) || seatOf(person.desk));
      else if (actor.target.room === room && actor.target.meeting) {
        held.add(actor.target.id);
        actor.assign(person, actor.target);
      } else pending.push([actor, person, room]);
      if (instant) settling.add(actor);
    }
    for (const [actor, person, room] of pending) {
      // Oda doluysa kendi masasında kalır, durumu etiketinde görünür.
      const free = seats.find((seat) => seat.room === room && !held.has(seat.id)) ?? seatOf(person.desk);
      held.add(free.id);
      actor.assign(person, free);
    }
    for (const actor of settling) actor.settle();
  }

  update(delta: number, period: Period) {
    this.lit.clear();
    if (this.returning && [...this.actors.values()].every(actor => actor.arrived)) {
      this.returning = false;
      this.breaks.clear();
    }
    if (delta > 0 && !this.returning && !this.assembled) this.wander(delta);
    for (const actor of this.actors.values()) {
      actor.update(delta);
      if (!actor.moving) {
        if (actor.seat.meeting) this.lit.add(actor.seat.room);
        else if (actor.person.status === "running") this.lit.add(actor.seat.id);
      }
      lightAt(period, actor.group.position.x, actor.group.position.z, actor.material.color);
    }
  }

  // Boştaki ajanlar arada kahve alır, konuşur veya panoya bakar. İş gelince hedef yeniden masadır.
  private wander(delta: number) {
    const idle = [...this.actors.values()].filter((actor) => actor.idle).map((actor) => ({ id: actor.person.id, room: seatOf(actor.person.desk).room }));
    this.breaks.update(delta, idle, (id) => this.actors.get(id)?.arrived ?? false);
    for (const { id } of idle) {
      const actor = this.actors.get(id)!;
      actor.target = this.breaks.spotOf(id) ?? seatOf(actor.person.desk);
    }
  }

  dispose() {
    for (const actor of this.actors.values()) actor.dispose();
    this.actors.clear();
    this.root.clear();
  }
}
