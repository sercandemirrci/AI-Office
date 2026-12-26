import * as THREE from "three";
import { readDistrict, type District } from "./neighborhood.ts";
import districtFile from "./assets/cevre.bin?url";
import dayStreet from "./assets/cevre-gunduz.webp?url";
import nightStreet from "./assets/cevre-aksam.webp?url";
import manifestJson from "./assets/ofis.json";
import dayGrid from "./assets/izgara-gunduz.json";
import eveningGrid from "./assets/izgara-aksam.json";
import binary from "./assets/ofis.bin?url";
import carpet from "./assets/hali.webp?url";
import dayLight from "./assets/isik-gunduz.webp?url";
import eveningLight from "./assets/isik-aksam.webp?url";
import fabric from "./assets/kumas.webp?url";
import oak from "./assets/mese.webp?url";
import parquet from "./assets/parke.webp?url";
import terrazzo from "./assets/terrazzo.webp?url";
import walnut from "./assets/ceviz.webp?url";

// Bina ve mobilyalar tools/office3d ile üretilir. Işığı önceden hesaplandığı için sahnede yalnızca doku okunur.

export type Period = "gunduz" | "aksam";
export type Quality = "yuksek" | "dusuk";
export type WallId = "k" | "g" | "b" | "d";

interface ModelData {
  vertices: [offset: number, count: number];
  indices: [offset: number, count: number, bytes: number];
  low: number[];
  span: number[];
  tile: number;
  parts: [material: string, start: number, count: number][];
}
type Item = [model: number, group: string, x: number, y: number, z: number, degrees: number, u: number, v: number, w: number, h: number];
export interface ScreenPlace {
  kind: string;
  seat: string | null;
  at: [number, number, number];
  face: number;
  tilt: number;
  size: [number, number];
}
const manifest = manifestJson as unknown as { models: ModelData[]; items: Item[]; screens: ScreenPlace[] };
export const screens = manifest.screens;

const vertexBytes = 24;
const textures: Record<string, string> = { mese: oak, ceviz: walnut, parke: parquet, terrazzo, kumas: fabric, hali: carpet };
const walls = new Set(["k", "g", "b", "d"]);
// Dosyadaki renkler sRGB baytıdır, gölgelendirici doğrusal değer bekler.
const linear = Uint16Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return Math.round((v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * 65535);
});
export const lightRange = { gunduz: dayGrid.range, aksam: eveningGrid.range };

export interface Part {
  material: string;
  wall: WallId | null;
  geometry: THREE.BufferGeometry;
}

// Aynı malzemeyi kullanan bütün modeller tek ağda birleşir. Böylece yüzlerce eşya birkaç çizim çağrısıyla görünür.
function merge(buffer: ArrayBuffer): Part[] {
  const view = new DataView(buffer);
  const groups = new Map<string, { item: Item; model: ModelData; start: number; count: number }[]>();
  for (const item of manifest.items) {
    const model = manifest.models[item[0]]!;
    const wall = walls.has(item[1]) ? item[1] : "";
    for (const [material, start, count] of model.parts) {
      const id = `${material}/${wall}`;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id)!.push({ item, model, start, count });
    }
  }
  return [...groups].map(([id, uses]) => {
    const [material, wall] = id.split("/") as [string, string];
    const total = uses.reduce((sum, use) => sum + use.count, 0);
    const position = new Float32Array(total * 3);
    const normal = new Int8Array(total * 4);
    const color = new Uint16Array(total * 4);
    const uv = new Float32Array(total * 2);
    const light = new Float32Array(total * 2);
    const index = new Uint32Array(total);
    let written = 0;
    let cursor = 0;
    for (const { item, model, start, count } of uses) {
      const [, , x, y, z, degrees, u, v, w, h] = item;
      const cos = Math.cos((degrees * Math.PI) / 180);
      const sin = Math.sin((degrees * Math.PI) / 180);
      const seen = new Map<number, number>();
      const [indexOffset, , bytes] = model.indices;
      for (let i = start; i < start + count; i += 1) {
        const source = bytes === 2 ? view.getUint16(indexOffset + i * 2, true) : view.getUint32(indexOffset + i * 4, true);
        let target = seen.get(source);
        if (target === undefined) {
          target = written;
          written += 1;
          seen.set(source, target);
          const at = model.vertices[0] + source * vertexBytes;
          const px = (view.getUint16(at, true) / 65535) * model.span[0]! + model.low[0]!;
          const py = (view.getUint16(at + 2, true) / 65535) * model.span[1]! + model.low[1]!;
          const pz = (view.getUint16(at + 4, true) / 65535) * model.span[2]! + model.low[2]!;
          position.set([px * cos + pz * sin + x, py + y, -px * sin + pz * cos + z], target * 3);
          uv.set([(view.getUint16(at + 8, true) / 65535) * model.tile, (view.getUint16(at + 10, true) / 65535) * model.tile], target * 2);
          light.set([(view.getUint16(at + 12, true) / 65535) * w + u, (view.getUint16(at + 14, true) / 65535) * h + v], target * 2);
          const nx = view.getInt8(at + 16);
          const nz = view.getInt8(at + 18);
          normal.set([nx * cos + nz * sin, view.getInt8(at + 17), -nx * sin + nz * cos, 0], target * 4);
          color.set([linear[view.getUint8(at + 20)]!, linear[view.getUint8(at + 21)]!, linear[view.getUint8(at + 22)]!, 65535], target * 4);
        }
        index[cursor] = target;
        cursor += 1;
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(position.slice(0, written * 3), 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normal.slice(0, written * 4), 4, true));
    geometry.setAttribute("color", new THREE.BufferAttribute(color.slice(0, written * 4), 4, true));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv.slice(0, written * 2), 2));
    geometry.setAttribute("uv1", new THREE.BufferAttribute(light.slice(0, written * 2), 2));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    return { material, wall: (wall || null) as WallId | null, geometry };
  });
}

async function read(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("3D ofis dosyaları okunamadı.");
  return response.arrayBuffer();
}

let building: Promise<Part[]> | undefined;
// Bina bellekte bir kez kurulur, ekran yeniden açılınca tekrar okunmaz.
export function loadBuilding(): Promise<Part[]> {
  building ??= read(binary).then(merge).catch((error: unknown) => {
    building = undefined;
    throw error;
  });
  return building;
}

let district: Promise<District> | undefined;
export function loadDistrict() {
  return district ??= read(districtFile).then(readDistrict).catch((error: unknown) => {
    district = undefined;
    throw error;
  });
}

const loader = new THREE.TextureLoader();
export interface Surfaces {
  maps: Record<string, THREE.Texture>;
  light: THREE.Texture;
  street: THREE.Texture;
}

// Düşük ayarda ışık haritası yarıya indirilir.
function shrink(texture: THREE.Texture, limit: number): THREE.Texture {
  const image = texture.image as HTMLImageElement;
  if (image.width <= limit) return texture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = limit;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, limit, limit);
  texture.dispose();
  return new THREE.CanvasTexture(canvas);
}

export async function loadSurfaces(period: Period, quality: Quality): Promise<Surfaces> {
  const names = Object.keys(textures);
  const [street, light, ...images] = await Promise.all([
    loader.loadAsync(period === "gunduz" ? dayStreet : nightStreet).then((texture) => shrink(texture, quality === "yuksek" ? 2048 : 1024)),
    loader.loadAsync(period === "gunduz" ? dayLight : eveningLight).then((texture) => shrink(texture, quality === "yuksek" ? 4096 : 2048)),
    ...names.map((name) => loader.loadAsync(textures[name]!)),
  ]);
  street.colorSpace = THREE.SRGBColorSpace;
  street.anisotropy = quality === "yuksek" ? 4 : 2;
  light!.colorSpace = THREE.SRGBColorSpace;
  light!.channel = 1;
  // Küçük parçalar birbirine karışmasın diye ara boyutlar üretilmez.
  light!.generateMipmaps = false;
  light!.minFilter = THREE.LinearFilter;
  for (const texture of images) {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = quality === "yuksek" ? 8 : 2;
  }
  return { street, light: light!, maps: Object.fromEntries(names.map((name, i) => [name, images[i]!])) };
}

const grids = { gunduz: dayGrid, aksam: eveningGrid };
// Bulunduğu noktadaki ışığı karaktere uygular. Böylece kişi, gölgedeki odada gölgede görünür.
export function lightAt(period: Period, x: number, z: number, target: THREE.Color) {
  const { columns, rows, step, values } = grids[period];
  const gx = Math.min(columns - 1.001, Math.max(0, x / step - 0.5));
  const gz = Math.min(rows - 1.001, Math.max(0, z / step - 0.5));
  const [ix, iz] = [Math.floor(gx), Math.floor(gz)];
  const [fx, fz] = [gx - ix, gz - iz];
  const at = (cx: number, cz: number, channel: number) => values[(cz * columns + cx) * 3 + channel]!;
  const mix = (channel: number) =>
    (at(ix, iz, channel) * (1 - fx) + at(ix + 1, iz, channel) * fx) * (1 - fz) + (at(ix, iz + 1, channel) * (1 - fx) + at(ix + 1, iz + 1, channel) * fx) * fz;
  return target.setRGB(mix(0), mix(1), mix(2), THREE.LinearSRGBColorSpace);
}
