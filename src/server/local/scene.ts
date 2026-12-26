import { OfficeError } from "../office/error.ts";

// Ajanın yazdığı sahne tarifi. Yalnızca buradaki alanlar ve sınırlar Blender'a ulaşır.
const shapes = ["box", "sphere", "cylinder", "cone", "torus", "plane", "text", "tube", "extrude", "lathe"] as const;
type Shape = (typeof shapes)[number];
type Triple = [number, number, number];

export interface SceneObject {
  name: string;
  type: Shape;
  location: Triple;
  rotation: Triple;
  size: Triple;
  scale: Triple;
  radius: number;
  radius_top: number;
  height: number;
  thickness: number;
  depth: number;
  sides: number;
  text: string;
  points: number[][];
  closed: boolean;
  bevel: number;
  smooth: boolean | null;
  material: string | null;
  cut: string[];
  repeat: { count: number; offset: Triple } | null;
  around: { count: number; center: [number, number]; angle: number } | null;
}

export interface Scene {
  title: string;
  objects: SceneObject[];
  materials: { name: string; color: string; metallic: number; roughness: number; glass: number; emission: number }[];
  lighting: "studio" | "day" | "evening";
  camera: { location: Triple | null; target: Triple | null; lens: number };
  ground: string | null;
  background: string;
  width: number;
  height: number;
  quality: "draft" | "final";
}

const maxObjects = 200;
const maxCopies = 2_000;
const maxPoints = 200;
const far = 10_000;

const numbers = (length: number, description: string) => ({ type: "array", items: { type: "number" }, minItems: length, maxItems: length, description });
const number = (description: string) => ({ type: "number", description });
const word = (description: string) => ({ type: "string", description });

export const sceneSchema = {
  type: "object",
  properties: {
    title: word("Modelin kısa adı"),
    objects: {
      type: "array", description: `En çok ${maxObjects} parça. Birim metre, Z yukarı, konum parçanın merkezidir.`,
      items: {
        type: "object", required: ["name", "type"],
        properties: {
          name: word("Benzersiz ad"), type: { type: "string", enum: [...shapes] },
          location: numbers(3, "x, y, z"), rotation: numbers(3, "derece"),
          size: numbers(3, "box ve plane: x, y, z ölçüsü"), scale: numbers(3, "sphere: eksen çarpanı"),
          radius: number("sphere, cylinder, cone (alt), torus"), radius_top: number("cone: üst yarıçap"),
          height: number("cylinder, cone, extrude yüksekliği. text: harf boyu"), thickness: number("tube ve torus: boru yarıçapı"),
          depth: number("text: kalınlık"), sides: number("cylinder, cone: kenar sayısı, 3-128"), text: word("text: yazı"),
          points: { type: "array", items: { type: "array", items: { type: "number" } }, description: "tube: [x,y,z] listesi. extrude: üstten görünen çokgenin [x,y] köşeleri. lathe: z ekseni çevresinde dönen profilin [yarıçap,z] noktaları" },
          closed: { type: "boolean", description: "tube: uçları birleştir" },
          bevel: number("Kenar pahı, metre. Gerçekçi kenar için 0,002-0,02"), smooth: { type: "boolean" },
          material: word("materials içindeki ad"),
          cut: { type: "array", items: { type: "string" }, description: "Bu parçadan çıkarılacak parçaların adları. Kesen parçalar görünmez." },
          repeat: { type: "object", description: "Dizi halinde çoğalt", properties: { count: { type: "number" }, offset: numbers(3, "adım") } },
          around: { type: "object", description: "Z ekseni çevresinde çoğalt", properties: { count: { type: "number" }, center: numbers(2, "x, y"), angle: { type: "number" } } },
        },
      },
    },
    materials: {
      type: "array", items: {
        type: "object", required: ["name", "color"],
        properties: { name: word("Ad"), color: word("#rrggbb"), metallic: number("0-1"), roughness: number("0-1"), glass: number("0-1, saydam cam"), emission: number("0-50, kendi ışığı") },
      },
    },
    lighting: { type: "string", enum: ["studio", "day", "evening"] },
    camera: { type: "object", description: "Boş bırakılırsa bütün model kadraja alınır", properties: { location: numbers(3, "x, y, z"), target: numbers(3, "bakılan nokta"), lens: number("mm, 18-120") } },
    ground: { type: ["string", "null"], description: "Zemin rengi #rrggbb. Zemin istenmiyorsa null" },
    background: word("Ortam rengi #rrggbb"),
    width: number("256-1600 piksel"), height: number("256-1600 piksel"),
    quality: { type: "string", enum: ["draft", "final"], description: "İlk denemede draft, teslimde final" },
  },
  required: ["title", "objects"],
};

export const blenderUrl = "yerel://blender";
export const sceneTool = "render_scene";
export const blenderTool = {
  name: sceneTool, schema: sceneSchema as Record<string, unknown>, readOnly: true,
  description: "Parça listesinden 3D model kurar, Blender ile ışıklandırıp görüntüsünü alır. PNG görüntü, GLB model ve düzenlenebilir .blend dosyası projeye kaydedilir. Sonuçta üçgen sayısı ve ölçüler döner.",
};

const fail = (message: string): never => {
  throw new OfficeError(400, message);
};
const record = (value: unknown, where: string): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : fail(`${where} bir nesne olmalı.`);

function reader(value: unknown, where: string, allowed: string[]) {
  const given = record(value, where);
  const stranger = Object.keys(given).find((key) => !allowed.includes(key));
  if (stranger !== undefined) fail(`${where} içinde ${stranger.slice(0, 40)} adlı bir alan yok.`);
  const has = (key: string) => given[key] !== undefined && given[key] !== null;
  const num = (key: string, fallback: number, low: number, high: number): number => {
    if (!has(key)) return fallback;
    const item = given[key];
    return typeof item === "number" && Number.isFinite(item) && item >= low && item <= high ? item : fail(`${where}, ${key}: ${low} ile ${high} arasında bir sayı olmalı.`);
  };
  const list = (key: string, length: number, limit = far): number[] | null => {
    if (!has(key)) return null;
    const item = given[key];
    return Array.isArray(item) && item.length === length && item.every((part) => typeof part === "number" && Number.isFinite(part) && Math.abs(part) <= limit)
      ? item : fail(`${where}, ${key}: ${length} sayılık bir liste olmalı.`);
  };
  const text = (key: string, limit: number): string | null => {
    if (!has(key)) return null;
    const item = given[key];
    return typeof item === "string" && item.trim() !== "" && item.length <= limit && !/[\u0000-\u0008\u000b-\u001f]/.test(item) ? item : fail(`${where}, ${key}: en çok ${limit} karakterlik bir metin olmalı.`);
  };
  const choice = <T extends string>(key: string, options: readonly T[], fallback?: T): T =>
    !has(key) && fallback !== undefined ? fallback : options.includes(given[key] as T) ? (given[key] as T) : fail(`${where}, ${key}: ${options.join(", ")} değerlerinden biri olmalı.`);
  const flag = (key: string): boolean | null => (!has(key) ? null : typeof given[key] === "boolean" ? (given[key] as boolean) : fail(`${where}, ${key}: true veya false olmalı.`));
  const color = (key: string, fallback: string): string => {
    const item = text(key, 7) ?? fallback;
    return /^#[0-9a-f]{6}$/i.test(item) ? item : fail(`${where}, ${key}: #rrggbb biçiminde bir renk olmalı.`);
  };
  const array = (key: string, limit: number): unknown[] => {
    if (!has(key)) return [];
    const item = given[key];
    return Array.isArray(item) && item.length <= limit ? item : fail(`${where}, ${key}: en çok ${limit} öğelik bir liste olmalı.`);
  };
  return { given, has, num, list, text, choice, flag, color, array };
}

const objectFields = Object.keys(sceneSchema.properties.objects.items.properties);

function readObject(value: unknown, index: number): SceneObject {
  const read = reader(value, `${index + 1}. parça`, objectFields);
  const type = read.choice("type", shapes);
  const name = read.text("name", 60) ?? fail(`${index + 1}. parçanın adı yok.`);
  const where = `${name} parçası`;
  const planar = type === "extrude" || type === "lathe";
  const points = read.array("points", maxPoints).map((point) =>
    Array.isArray(point) && point.length === (planar ? 2 : 3) && point.every((part) => typeof part === "number" && Number.isFinite(part) && Math.abs(part) <= far)
      ? (point as number[]) : fail(`${where}: points öğeleri ${planar ? 2 : 3} sayıdan oluşmalı.`));
  if (type === "extrude" && points.length < 3) fail(`${where}: extrude için en az 3 köşe gerekir.`);
  if ((type === "lathe" || type === "tube") && points.length < 2) fail(`${where}: ${type} için en az 2 nokta gerekir.`);
  if (type === "lathe" && points.some((point) => point[0]! < 0)) fail(`${where}: lathe yarıçapı eksi olamaz.`);
  const text = read.text("text", 200) ?? "";
  if (type === "text" && !text) fail(`${where}: text alanı boş.`);
  const size = (read.list("size", 3) ?? [1, 1, 1]) as Triple;
  const scale = (read.list("scale", 3, 100) ?? [1, 1, 1]) as Triple;
  if ([...size, ...scale].some((item) => item <= 0)) fail(`${where}: ölçüler sıfırdan büyük olmalı.`);
  const radius = read.num("radius", 0.5, 0.0001, far);
  const repeat = read.has("repeat") ? reader(read.given.repeat, `${where}, repeat`, ["count", "offset"]) : null;
  const around = read.has("around") ? reader(read.given.around, `${where}, around`, ["count", "center", "angle"]) : null;
  const whole = (item: number) => (Number.isInteger(item) ? item : fail(`${where}: adet tam sayı olmalı.`));
  return {
    name, type, text, points, size, scale, radius,
    location: (read.list("location", 3) ?? [0, 0, 0]) as Triple, rotation: (read.list("rotation", 3) ?? [0, 0, 0]) as Triple,
    radius_top: read.num("radius_top", 0, 0, far), height: read.num("height", type === "text" ? 0.3 : 1, 0.0001, far),
    thickness: read.num("thickness", 0.05, 0.0001, far), depth: read.num("depth", 0.04, 0, far), sides: whole(read.num("sides", 48, 3, 128)),
    closed: read.flag("closed") ?? false, bevel: read.num("bevel", 0, 0, 100), smooth: read.flag("smooth"), material: read.text("material", 60),
    cut: read.array("cut", 20).map((item) => (typeof item === "string" ? item : fail(`${where}: cut parça adlarından oluşmalı.`))),
    repeat: repeat && { count: whole(repeat.num("count", 1, 1, 500)), offset: (repeat.list("offset", 3) ?? [1, 0, 0]) as Triple },
    around: around && { count: whole(around.num("count", 1, 1, 500)), center: (around.list("center", 2) ?? [0, 0]) as [number, number], angle: around.num("angle", 360, -360, 360) },
  };
}

export function readScene(input: unknown): Scene {
  const read = reader(input, "Sahne", Object.keys(sceneSchema.properties));
  const objects = read.array("objects", maxObjects).map(readObject);
  if (objects.length === 0) fail("Sahnede en az bir parça olmalı.");
  const names = new Set(objects.map((item) => item.name));
  if (names.size !== objects.length) fail("Parça adları yineleniyor.");
  const materials = read.array("materials", 60).map((value, index) => {
    const item = reader(value, `${index + 1}. malzeme`, ["name", "color", "metallic", "roughness", "glass", "emission"]);
    return {
      name: item.text("name", 60) ?? fail(`${index + 1}. malzemenin adı yok.`), color: item.color("color", "#c9ccd1"), metallic: item.num("metallic", 0, 0, 1),
      roughness: item.num("roughness", 0.5, 0, 1), glass: item.num("glass", 0, 0, 1), emission: item.num("emission", 0, 0, 50),
    };
  });
  const known = new Set(materials.map((item) => item.name));
  if (known.size !== materials.length) fail("Malzeme adları yineleniyor.");
  const cutters = new Set(objects.flatMap((item) => item.cut));
  for (const item of objects) {
    if (item.material && !known.has(item.material)) fail(`${item.name} parçasının malzemesi (${item.material}) tanımlı değil.`);
    const missing = item.cut.find((name) => !names.has(name) || name === item.name);
    if (missing !== undefined) fail(`${item.name} parçasını kesen ${missing} bulunamadı.`);
    if (item.cut.length > 0 && cutters.has(item.name)) fail(`${item.name} hem kesen hem kesilen parça olamaz.`);
  }
  if (cutters.size === objects.length) fail("Görünen parça kalmadı.");
  if (objects.reduce((total, item) => total + (item.repeat?.count ?? 1) * (item.around?.count ?? 1), 0) > maxCopies) fail(`Çoğaltmalarla birlikte en çok ${maxCopies} parça olabilir.`);
  const camera = reader(read.given.camera ?? {}, "Kamera", ["location", "target", "lens"]);
  const pixels = (key: string, fallback: number) => Math.round(read.num(key, fallback, 256, 1_600));
  return {
    title: read.text("title", 80) ?? fail("Sahnenin adı yok."), objects, materials,
    lighting: read.choice("lighting", ["studio", "day", "evening"] as const, "studio"),
    camera: { location: camera.list("location", 3) as Triple | null, target: camera.list("target", 3) as Triple | null, lens: camera.num("lens", 50, 18, 120) },
    ground: read.given.ground === null ? null : read.color("ground", "#e9e7e2"), background: read.color("background", "#dfe6ee"),
    width: pixels("width", 1_280), height: pixels("height", 800), quality: read.choice("quality", ["draft", "final"] as const, "draft"),
  };
}
