import { outskirts } from "./outskirts.ts";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Button } from "../ui.tsx";
import { lightRange, loadBuilding, loadDistrict, loadSurfaces, type Part, type Period, type Quality, type Surfaces, type WallId } from "./building.ts";
import { Crowd, loadPeople, type Person } from "./crowd.ts";
import { groundLevel, lampGlow, moveCars, roadLight, streetPlane, type District } from "./neighborhood.ts";
import { arrange, pipSize, tagHeight, type Placement, type Tag } from "./labels.ts";
import { rooms, seatOf, size } from "./places.ts";
import { Screens } from "./screens.ts";
import { Outdoors, type World } from "./world.tsx";
import { OfficeView } from "./view.ts";

export interface Resident extends Person {
  name: string;
  state: string;
  tone: string;
}

// Dikkat isteyen durumların etiketi önce yerleşir.
const ranks: Record<string, number> = { waiting_user: 1, waiting_connection: 1, failed: 1, waiting_quota: 1, interrupted: 1, running: 2, reviewing: 2, completed: 2, queued: 3 };

interface Props {
  world: World;
  follow: string;
  board: string;
  gather():void;
  gathered:boolean;
  instant:boolean;
  onArrivals(n:number):void;
  people: Resident[];
  roomNames: Record<string, string>;
  selectedId: string | undefined;
  onSelect(id: string): void;
  period: Period;
  quality: Quality;
  reduced: boolean;
  onEmpty(): void;
  onLost(reason: string): void;
}

const family = '"Mona Sans Variable", "Segoe UI", sans-serif';
// Tuval yazıları ve etiket genişlikleri yazı tipi hazır olmadan ölçülmez.
const loadFont = () => Promise.all(["600 12px", "600 72px"].map((size) => document.fonts.load(`${size} ${family}`, "Ağışİöüç"))).catch(() => undefined);

// Durum halkasının rengi. Boştaki ajanın halkası yoktur.
const halo: Record<string, [day: string, night: string]> = {
  running: ["#12884a", "#7ee8ab"], reviewing: ["#6a45bd", "#c6b5ff"], completed: ["#0b7284", "#7be0e3"], failed: ["#c4362a", "#ff9d90"],
  waiting_user: ["#b56a00", "#ffc772"], waiting_connection: ["#b56a00", "#ffc772"], waiting_quota: ["#b56a00", "#ffc772"], interrupted: ["#b56a00", "#ffc772"],
};

const wallIds: WallId[] = ["k", "g", "b", "d"];
const daylight = { gunduz: { sun: 1.9, sky: 1.85, shadow: 0.3, exposure: 1.3 }, aksam: { sun: 1.0, sky: 3.0, shadow: 0.3, exposure: 1.5 } };

function partMaterial(name: string, surfaces: Surfaces, period: Period): THREE.Material {
  if (name === "cam") return new THREE.MeshBasicMaterial({ color: period === "gunduz" ? "#e4f1f2" : "#9fc0cc", transparent: true, opacity: 0.11, depthWrite: false });
  if (name === "isikli") return new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: period === "gunduz" });
  if (name === "kesit") return new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: period === "gunduz" ? "#ffffff" : "#93a0ad" });
  if (name === "metal") return new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.34, envMapIntensity: period === "gunduz" ? 0.9 : 0.4 });
  return new THREE.MeshBasicMaterial({
    vertexColors: true, map: surfaces.maps[name] ?? null, lightMap: surfaces.light, lightMapIntensity: lightRange[period] * Math.PI, dithering: true,
  });
}

function Neighborhood({ models, street, evening, reduced }: {
  models: District; street: THREE.Texture; evening: boolean; reduced: boolean;
}) {
  const block = useMemo(() => models.block(evening), [models, evening]);
  const extras=useMemo(()=>outskirts(block,evening),[block,evening]);
  useEffect(()=>()=>extras.dispose(),[extras]);
  useFrame(({camera})=>extras.update(camera));
  const vehicle = useMemo(() => models.vehicle(evening), [models, evening]);
  const light = useMemo(() => roadLight(evening), [evening]);
  const ground = useMemo(streetPlane, []);
  useEffect(() => () => ground.dispose(), [ground]);
  const glow = useMemo(() => evening ? lampGlow() : null, [evening]);
  useEffect(() => () => { glow?.map.dispose(); glow?.geometry.dispose(); }, [glow]);
  const plane = useMemo(() => new THREE.PlaneGeometry(256 / 24, 4).rotateX(-Math.PI / 2).translate(128 / 24 - 3.25, 0.012, 0), []);
  const traffic = useRef<THREE.InstancedMesh>(null);
  const spots = useRef<THREE.InstancedMesh>(null);
  const time = useRef(0);
  useEffect(() => () => plane.dispose(), [plane]);
  useEffect(() => () => { block.dispose(); vehicle.dispose(); light.dispose(); }, [block, vehicle, light]);
  useLayoutEffect(() => {
    moveCars(traffic.current!, time.current, spots.current!, evening);
  }, [vehicle, evening]);
  useFrame((_, delta) => {
    if (reduced) return;
    time.current += Math.min(delta, 0.1);
    moveCars(traffic.current!, time.current, spots.current!, evening);
  });
  return (
    <group position={[size[0] / 2, groundLevel, size[1] / 2]} renderOrder={4}>
      <primitive object={extras.group} dispose={null}/>
      <mesh geometry={ground} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <meshBasicMaterial map={street} toneMapped={false} />
      </mesh>
      <mesh geometry={block} raycast={() => null}>
        <meshBasicMaterial vertexColors toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      {glow && <points geometry={glow.geometry} raycast={() => null}>
        <pointsMaterial map={glow.map} transparent size={28} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </points>}
      <instancedMesh ref={traffic} args={[vehicle, undefined, 4]} frustumCulled={false} raycast={() => null}>
        <meshBasicMaterial vertexColors toneMapped={false} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={spots} args={[plane, undefined, 4]} frustumCulled={false} raycast={() => null}>
        <meshBasicMaterial map={light} transparent depthWrite={false} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

function Building({ parts, surfaces, period, view }: { parts: Part[]; surfaces: Surfaces; period: Period; view: OfficeView }) {
  const materials = useMemo(() => new Map([...new Set(parts.map((part) => part.material))].map((name) => [name, partMaterial(name, surfaces, period)])), [parts, surfaces, period]);
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials]);
  const gl = useThree((state) => state.gl);
  // Yansıma yalnızca metal yüzeylerde kullanılır.
  useLayoutEffect(() => {
    const metal = materials.get("metal") as THREE.MeshStandardMaterial | undefined;
    if (!metal) return;
    const generator = new THREE.PMREMGenerator(gl);
    const target = generator.fromScene(new RoomEnvironment(), 0.04);
    metal.envMap = target.texture;
    return () => {
      metal.envMap = null;
      target.dispose();
      generator.dispose();
    };
  }, [gl, materials]);
  const walls = useRef(new Map<WallId, THREE.Group>());
  useFrame(() => {
    const shown = view.walls();
    for (const id of wallIds) {
      const group = walls.current.get(id);
      if (group) group.visible = shown[id];
    }
  });
  const draw = (part: Part) => (
    <mesh key={part.material} geometry={part.geometry} material={materials.get(part.material)!} renderOrder={part.material === "cam" ? 3 : 0} raycast={() => null} dispose={null} />
  );
  return (
    <>
      {parts.filter((part) => !part.wall).map(draw)}
      {wallIds.map((id) => (
        <group key={id} ref={(group) => { if (group) walls.current.set(id, group); }}>{parts.filter((part) => part.wall === id).map(draw)}</group>
      ))}
    </>
  );
}

// Oda adları mimari plandaki gibi zemine yazılır.
function signTexture(text: string, dark: boolean): { texture: THREE.CanvasTexture; ratio: number } {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const font = `600 72px ${family}`;
  context.font = font;
  context.fontStretch = "expanded";
  canvas.width = Math.ceil(context.measureText(text).width) + 16;
  canvas.height = 96;
  context.font = font;
  context.fontStretch = "expanded";
  context.textBaseline = "middle";
  context.fillStyle = dark ? "#e9dcc4" : "#1b2b30";
  context.fillText(text, 8, 50);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, ratio: canvas.width / canvas.height };
}

function Sign({ text, at, period, view }: { text: string; at: [number, number]; period: Period; view: OfficeView }) {
  const { texture, ratio } = useMemo(() => signTexture(text, period === "aksam"), [text, period]);
  useEffect(() => () => texture.dispose(), [texture]);
  const height = Math.min(0.62, 3.6 / ratio);
  const mesh = useRef<THREE.Mesh>(null);
  // Kamera kuzeye geçince yazı ters kalmasın diye döner.
  useFrame(() => { mesh.current!.rotation.z = Math.cos(view.now.azimuth) < -0.02 ? Math.PI : 0; });
  return (
    <mesh ref={mesh} position={[at[0], 0.018, at[1]]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} renderOrder={1}>
      <planeGeometry args={[height * ratio, height]} />
      <meshBasicMaterial map={texture} transparent opacity={0.78} depthWrite={false} />
    </mesh>
  );
}

function Light({ period, shadows }: { period: Period; shadows: boolean }) {
  const gl = useThree((state) => state.gl);
  const level = daylight[period];
  useLayoutEffect(() => { gl.toneMappingExposure = level.exposure; }, [gl, level]);
  const sun = useRef<THREE.DirectionalLight>(null);
  useLayoutEffect(() => {
    const light = sun.current!;
    light.target.position.set(size[0] / 2, 0, size[1] / 2);
    light.target.updateMatrixWorld();
  }, []);
  return (
    <>
      <hemisphereLight args={["#ffffff", "#c9b8a2", level.sky]} />
      {/* Hesaplanmış ışıkla aynı yön: kuzeybatı */}
      <directionalLight ref={sun} position={[size[0] / 2 - 15, 20, size[1] / 2 - 9.4]} intensity={level.sun} castShadow={shadows}
        shadow-mapSize={[2048, 2048]} shadow-camera-left={-16} shadow-camera-right={16} shadow-camera-top={13} shadow-camera-bottom={-13} shadow-camera-near={4} shadow-camera-far={46} shadow-radius={5} shadow-bias={-0.0006} />
      {shadows && (
        <mesh position={[size[0] / 2, 0.0165, size[1] / 2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={() => null} renderOrder={1}>
          <planeGeometry args={[size[0], size[1]]} />
          <shadowMaterial opacity={level.shadow} color="#1a1410" depthWrite={false} />
        </mesh>
      )}
    </>
  );
}

const measure = document.createElement("canvas").getContext("2d")!;
function tagWidth(person: Resident): number {
  measure.font = `600 12px ${family}`;
  const name = measure.measureText(person.name).width;
  measure.font = `11px ${family}`;
  return Math.ceil(Math.max(name, measure.measureText(person.state).width + 13)) + 22;
}

function People({ gltf, view, tags, beacon, ...props }: Props & { beacon:RefObject<HTMLButtonElement|null>; gltf: GLTF; view: OfficeView; tags: RefObject<Map<string, HTMLElement>> }) {
  const { people, period, quality, reduced, selectedId, onSelect } = props;
  const { camera, size: frame, invalidate } = useThree();
  const shadows = quality === "yuksek";
  const crowd = useMemo(() => new Crowd(gltf, shadows), [gltf, shadows]);
  const screens = useMemo(() => new Screens(), []);
  useEffect(()=>{screens.board(props.board); invalidate();},[screens,props.board,invalidate]);
  useEffect(() => () => crowd.dispose(), [crowd]);
  useEffect(() => () => screens.dispose(), [screens]);
  const first = useRef(true);
  const [ids, setIds] = useState<string[]>([]);
  const [hovered, setHovered] = useState<string | null>(null);
  const placements = useRef(new Map<string, Placement>());
  const widths = useMemo(() => new Map(people.map((person) => [person.id, tagWidth(person)])), [people]);
  const proxies = useRef(new Map<string, THREE.Mesh>());
  const ring = useRef<THREE.Mesh>(null);
  const halos = useRef(new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>());
  const clock = useRef(0);
  const elapsed = useRef(1);

  useLayoutEffect(() => {
    crowd.sync(people, reduced || props.instant || first.current);
    first.current = false;
    elapsed.current = 1;
    setIds([...crowd.actors.keys()]);
    invalidate();
  }, [crowd, people, reduced, props.instant, invalidate]);

  // Sürekli çizim kapalıyken seçim değişince de yeni kare gerekir.
  useEffect(() => {
    elapsed.current = 1;
    invalidate();
  }, [selectedId, hovered, invalidate]);

  useEffect(() => {
    document.body.style.cursor = hovered ? "pointer" : "";
    return () => { document.body.style.cursor = ""; };
  }, [hovered]);

  const arrived=useRef(-1);
  const spot = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, raw) => {
    // Sekme arkadayken biriken süre tek karede uygulanmaz.
    const delta = reduced ? 0 : Math.min(raw, 0.1);
    const target = crowd.actors.get(props.follow);
    if(target) view.focus(target.group.position.x,target.group.position.z);
    const moving = view.update(camera as THREE.OrthographicCamera, Math.min(raw, 0.1));
    crowd.update(delta, period);
    if(beacon.current){
      spot.set(13.3,1.65,13.25).project(camera);
      const x=Math.min(frame.width-75,Math.max(75,(spot.x+1)*frame.width/2));
      const y=Math.min(frame.height-22,Math.max(22,(1-spot.y)*frame.height/2));
      beacon.current.style.transform="translate("+Math.round(x)+"px,"+Math.round(y)+"px) translate(-50%,-50%)";
    }
    if(props.gathered){
      let count=0;
      for(const actor of crowd.actors.values())if(actor.arrived&&actor.seat.room==="gorusme")count++;
      if(count!==arrived.current){arrived.current=count;props.onArrivals(count);}
    }else arrived.current=-1;
    screens.set(crowd.lit, reduced);
    screens.update(delta);
    elapsed.current += raw;
    clock.current += delta;
    const list: Tag[] = [];
    for (const [index, person] of people.entries()) {
      const actor = crowd.actors.get(person.id);
      const seat = seatOf(person.desk);
      const label = tags.current.get(person.id);
      const atDesk = String(!!actor && actor.arrived && actor.seat === seat);
      if (label && label.dataset.atDesk !== atDesk) label.dataset.atDesk = atDesk;
      const x = actor ? actor.group.position.x : seat.at[0];
      const z = actor ? actor.group.position.z : seat.at[1];
      spot.set(x, actor ? actor.height : 1.05, z).project(camera);
      list.push({
        id: person.id, x: ((spot.x + 1) / 2) * frame.width, y: ((1 - spot.y) / 2) * frame.height, width: widths.get(person.id) ?? 90,
        rank: person.id === selectedId || person.id === hovered ? 0 : ranks[person.tone] ?? 4,
      });
      proxies.current.get(person.id)?.position.set(x, 0.8, z);
      if (person.id === selectedId) ring.current?.position.set(x, 0.02, z);
      const light = halos.current.get(person.id);
      if (light) {
        light.position.set(x, 0.019, z);
        // Çalışanın halkası dışa doğru yayılır, ötekiler sabit durur.
        const wave = person.tone === "running" && !reduced ? (clock.current * 0.45 + index * 0.31) % 1 : null;
        light.scale.setScalar(wave === null ? 1 : 0.85 + wave * 0.6);
        light.material.opacity = wave === null ? 0.75 : 0.95 * (1 - wave) ** 1.5;
      }
    }
    if (elapsed.current > 0.18 || reduced) {
      placements.current = arrange(list);
      elapsed.current = 0;
    }
    for (const tag of list) {
      const element = tags.current.get(tag.id);
      const place = placements.current.get(tag.id);
      if (!element || !place) continue;
      element.dataset.boy = place.full ? "tam" : "kisa";
      element.style.setProperty("--kalkma", `${place.lift}px`);
      // Tam piksele oturan yazı keskin kalır.
      const [width, height] = place.full ? [tag.width, tagHeight] : [pipSize, pipSize];
      element.style.transform = `translate(${Math.round(tag.x - width / 2)}px, ${Math.round(tag.y - height - place.lift)}px)`;
      // Yukarı kayan etiketin çizgisi öteki etiketlerin arkasından geçer.
      element.style.zIndex = String(place.lift > 0 ? 1 : tag.rank === 0 ? 3 : 2);
    }
    if (moving && reduced) invalidate();
  });

  const pick = (id: string) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (!view.dragged) onSelect(id);
  };
  return (
    <>
      <primitive object={crowd.root} dispose={null} />
      <primitive object={screens.mesh} dispose={null} raycast={() => null} />
      {ids.map((id) => (
        <mesh key={id} ref={(mesh) => { if (mesh) proxies.current.set(id, mesh); else proxies.current.delete(id); }}
          onClick={pick(id)} onPointerOver={(event) => { event.stopPropagation(); setHovered(id); }} onPointerOut={() => setHovered((now) => (now === id ? null : now))}>
          <cylinderGeometry args={[0.34, 0.34, 1.65, 8]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} transparent opacity={0} />
        </mesh>
      ))}
      {people.filter((person) => person.present && halo[person.tone]).map((person) => (
        <mesh key={person.id} ref={(mesh) => { if (mesh) halos.current.set(person.id, mesh as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>); else halos.current.delete(person.id); }}
          rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} renderOrder={2}>
          <ringGeometry args={[0.5, 0.56, 48]} />
          <meshBasicMaterial color={halo[person.tone]![period === "gunduz" ? 0 : 1]} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} visible={selectedId !== undefined} raycast={() => null} renderOrder={2}>
        <ringGeometry args={[0.44, 0.52, 48]} />
        <meshBasicMaterial color={period === "gunduz" ? "#0b6170" : "#7be0e3"} transparent opacity={0.9} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}

// Yüksek yenileme hızlı ekranda sahne saniyede en çok yaklaşık 60 kez çizilir, ekran kartı boşuna yorulmaz.
const frameMs = 1000 / 60 - 2;

function Frame({ view, box, reduced, playing, onLost }: { view: OfficeView; box: RefObject<HTMLDivElement | null>; reduced: boolean; playing: boolean; onLost(reason: string): void }) {
  const { gl, size: frame, invalidate } = useThree();
  view.reduced = reduced;
  useLayoutEffect(() => {
    view.resize(frame.width, frame.height);
    invalidate();
  }, [view, frame.width, frame.height, invalidate]);
  useEffect(() => {
    if (!playing) return;
    let handle = 0;
    let last = 0;
    const tick = (now: number) => {
      handle = requestAnimationFrame(tick);
      if (now - last < frameMs) return;
      last = now;
      invalidate();
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [playing, invalidate]);
  // Etiketlerin üzerinde de çalışsın diye bütün alan dinlenir.
  useEffect(() => view.listen(box.current!, invalidate), [view, box, invalidate]);
  useEffect(() => {
    const lost = (event: Event) => {
      event.preventDefault();
      onLost("Ekran kartı 3D görünümü durdurdu.");
    };
    gl.domElement.addEventListener("webglcontextlost", lost);
    return () => gl.domElement.removeEventListener("webglcontextlost", lost);
  }, [gl, onLost]);
  return null;
}

type Assets = { parts: Part[]; gltf: GLTF; district: District };

export default function OfficeScene(props: Props) {
  const { people, period, quality, reduced, onEmpty, selectedId, onSelect, onLost, roomNames } = props;
  const [assets, setAssets] = useState<Assets | null>(null);
  const [surfaces, setSurfaces] = useState<{ period: Period; data: Surfaces } | null>(null);
  const [visible, setVisible] = useState(true);
  const view = useMemo(() => new OfficeView(), []);
  const box = useRef<HTMLDivElement>(null);
  const beacon=useRef<HTMLButtonElement>(null);
  const inRoom=useRef(false);
  useEffect(()=>{
    if(props.gathered){
      view.focus(13.3,13.25);
      if((box.current?.clientWidth??0)>700)view.pan(-145,0);
    }else if(inRoom.current)view.reset();
    inRoom.current=props.gathered;
    refresh.current();
  },[props.gathered,view]);
  const tags = useRef(new Map<string, HTMLElement>());
  const refresh = useRef(() => {});

  useEffect(() => {
    let current = true;
    Promise.all([loadBuilding(), loadPeople(), loadDistrict(), loadFont()]).then(
      ([parts, gltf, district]) => current && setAssets({ parts, gltf, district }),
      () => current && onLost("3D ofis dosyaları açılamadı."),
    );
    return () => { current = false; };
  }, [onLost]);
  useEffect(() => {
    let current = true;
    loadSurfaces(period, quality).then(
      (data) => {
        if (current) setSurfaces({ period, data });
        else Object.values(data.maps).concat(data.light, data.street).forEach((texture) => texture.dispose());
      },
      () => current && onLost("3D ofis dosyaları açılamadı."),
    );
    return () => { current = false; };
  }, [period, quality, onLost]);
  useEffect(() => () => {
    if (surfaces) Object.values(surfaces.data.maps).concat(surfaces.data.light, surfaces.data.street).forEach((texture) => texture.dispose());
  }, [surfaces]);

  // Görünmeyen sahne çizilmez.
  useEffect(() => {
    let inside = true;
    const check = () => setVisible(inside && document.visibilityState === "visible");
    const observer = new IntersectionObserver(([entry]) => {
      inside = entry?.isIntersecting ?? true;
      check();
    });
    observer.observe(box.current!);
    document.addEventListener("visibilitychange", check);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  // Listeden seçilen ajan çerçevenin dışındaysa kamera ona yaklaşır.
  const chosen = useRef(selectedId);
  useEffect(() => {
    if (chosen.current === selectedId) return;
    chosen.current = selectedId;
    const element = selectedId && tags.current.get(selectedId);
    if (!element || !box.current) return;
    const [tag, frame] = [element.getBoundingClientRect(), box.current.getBoundingClientRect()];
    if (tag.left < frame.left || tag.right > frame.right || tag.top < frame.top || tag.bottom > frame.bottom) {
      const person = people.find((item) => item.id === selectedId);
      if (person) view.focus(...seatOf(person.desk).at);
      refresh.current();
    }
  }, [selectedId, people, view]);

  const act = (work: () => void) => () => {
    work();
    refresh.current();
  };
  const step = 80;
  const keys: Record<string, () => void> = {
    ArrowLeft: () => view.pan(step, 0), ArrowRight: () => view.pan(-step, 0), ArrowUp: () => view.pan(0, step), ArrowDown: () => view.pan(0, -step),
    "+": () => view.zoom(1.25), "=": () => view.zoom(1.25), "-": () => view.zoom(0.8), q: () => view.rotate(-Math.PI / 12), e: () => view.rotate(Math.PI / 12), Home: () => view.reset(),
  };
  const ready = assets && surfaces;
  // Işık haritası gelene kadar önceki görünüm korunur.
  const shown = surfaces?.period ?? period;
  return (
    <div className="scene" data-period={shown}>
      <div className="stage" data-light={props.world.phase} data-weather={props.world.weather} ref={box}>
        <div className="scene-view" role="group" aria-label="3D ofis. Ok tuşları kaydırır, artı ve eksi yakınlaştırır, Q ve E döndürür, Home baştan gösterir." tabIndex={0}
          onKeyDown={(event) => {
            const action = event.ctrlKey || event.altKey || event.metaKey ? undefined : keys[event.key.length === 1 ? event.key.toLowerCase() : event.key];
            if (!action) return;
            event.preventDefault();
            act(action)();
          }}>
          <Canvas key={quality} onPointerMissed={() => { if (!view.dragged) onEmpty(); }} orthographic flat={false} frameloop={visible ? "demand" : "never"} dpr={quality === "yuksek" ? [1, 2] : 1}
            shadows={quality === "yuksek" ? { type: THREE.PCFShadowMap } : false}
            gl={{ antialias: quality === "yuksek", powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping }}
            onCreated={(state) => { refresh.current = state.invalidate; }}>
            <Frame view={view} box={box} reduced={reduced} playing={visible && !reduced} onLost={onLost} />
            {ready && (
              <>
                <Light period={shown} shadows={quality === "yuksek"} />
                <Outdoors gltf={assets.gltf} world={props.world} reduced={reduced}/>
                <Neighborhood models={assets.district} street={surfaces.data.street} evening={shown === "aksam"} reduced={reduced} />
                <Building parts={assets.parts} surfaces={surfaces.data} period={shown} view={view} />
                {rooms.map((room) => <Sign key={room.id} text={roomNames[room.id] ?? room.name} at={room.sign} period={shown} view={view} />)}
                <People {...props} beacon={beacon} period={shown} gltf={assets.gltf} view={view} tags={tags} />
              </>
            )}
          </Canvas>
        </div>
        {/* Aynı bilgi üstteki ajan listesinde ve ayrıntısında metin olarak bulunur. */}
        {ready&&!props.gathered&&<Button ref={beacon} className="call-team" aria-label="Görüşme odasında toplantı başlat"
          onPointerDown={e=>e.stopPropagation()} onClick={props.gather}><span aria-hidden="true">✦</span> Toplantı başlat</Button>}
        <div className="tags" data-gathering={props.gathered} aria-hidden="true">
          {ready && people.map((person) => (
            <div key={person.id} className="tag" data-status={person.tone} data-boy="kisa" data-secili={person.id === selectedId || undefined} style={{ "--en": `${tagWidth(person)}px` } as CSSProperties}
              ref={(element) => { if (element) tags.current.set(person.id, element); else tags.current.delete(person.id); }}
              onClick={() => { if (!view.dragged) onSelect(person.id); }}>
              <span className="tag-name">{person.name}</span>
              <span className="tag-state">{person.state}</span>
            </div>
          ))}
        </div>
      </div>
      {!ready && <p className="scene-wait" role="status">3D ofis hazırlanıyor…</p>}
      <div className="scene-tools" role="group" aria-label="Kamera">
        <Button aria-label="Yakınlaştır" onClick={act(() => view.zoom(1.35))}>+</Button>
        <Button aria-label="Uzaklaştır" onClick={act(() => view.zoom(1 / 1.35))}>−</Button>
        <Button aria-label="Sola döndür" onClick={act(() => view.turnSide(-1))}>↺</Button>
        <Button aria-label="Sağa döndür" onClick={act(() => view.turnSide(1))}>↻</Button>
        <Button onClick={act(() => view.reset())}>Baştan göster</Button>
        <select aria-label="Manzaraya git" disabled={props.gathered||!!props.follow} value="" onChange={e=>{
          const i=Number(e.target.value);
          if(!i)return;
          view.visit(i);
          refresh.current();
        }}>
          <option value="">Manzaralar</option>
          {["Kuzeybatı","Kuzeydoğu","Güneybatı","Güneydoğu"].map((v,i)=><option key={v} value={i+1}>{v}</option>)}
        </select>
      </div>
    </div>
  );
}
