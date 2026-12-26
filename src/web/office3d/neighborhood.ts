import * as THREE from "three";
import { unzlibSync } from "fflate";

// Blender'da üretilen köşe kayıtları iki temanın ışığını birlikte taşır.
// Aynı modelin ikinci bir kopyasını indirmeden görünüm değiştirilebilir.
export const groundLevel = -0.55;
const street = 14.11;
const carStarts = [46, 81, 90, 59];
const transform = new THREE.Matrix4();
const paint = [0xffd59a, 0xa4cce2, 0xe69381, 0xfffdf6].map(color => new THREE.Color(color));
const lit = new THREE.Color();
const lamps = [-21, -12, -4, 4, 12, 21];
const srgb = Uint16Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return Math.round((v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * 65535);
});

export function readDistrict(data: ArrayBuffer) {
  const bytes = unzlibSync(new Uint8Array(data));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let start = 0;
  function readMesh() {
    const count = view.getUint32(start, true);
    const indices = view.getUint32(start + 4, true);
    start += 8;
    if (!count || start + count * 12 + indices * 4 > bytes.length) throw new Error("Çevre modeli okunamadı.");
    const position = new Float32Array(count * 3);
    const day = new Uint16Array(count * 3);
    const night = new Uint16Array(count * 3);
    for (let i = 0; i < count; i++, start += 12) {
      for (let c = 0; c < 3; c++) {
        position[i * 3 + c] = view.getInt16(start + c * 2, true) / 1000;
        day[i * 3 + c] = srgb[bytes[start + 6 + c]];
        night[i * 3 + c] = srgb[bytes[start + 9 + c]];
      }
    }
    const index = new Uint32Array(bytes.buffer, bytes.byteOffset + start, indices);
    start += indices * 4;
    return (evening: boolean) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
      geometry.setAttribute("color", new THREE.BufferAttribute(evening ? night : day, 3, true));
      geometry.setIndex(new THREE.BufferAttribute(index, 1));
      return geometry;
    };
  }
  return { block: readMesh(), vehicle: readMesh() };
}
export type District = ReturnType<typeof readDistrict>;

// Merkezde 64 metrelik ışık haritasını birebir koru. Uzak açılarda
// yalnızca yapı olmayan son 1,5 metreyi yansıt. Köşelerdeki gölgeler
// tekrarlanmaz ve çim dokusu uzun çizgilere dönüşmez.
export function streetPlane() {
  const rings = 16;
  const segments = rings * 2 + 1;
  const plane = new THREE.PlaneGeometry(192, 192, segments, segments);
  const { position, uv } = plane.attributes;
  const axis = Array.from({ length: segments + 1 }, (_, i) => {
    const sign = i <= rings ? -1 : 1;
    const band = i <= rings ? rings - i : i - rings - 1;
    return {
      at: sign * (band === rings ? 96 : 32 + band * 1.5),
      uv: 0.5 + sign * (32 - (band % 2) * 1.5) / 64,
    };
  });
  for (let i = 0; i < position.count; i++) {
    const x = axis[i % axis.length], y = axis[segments - Math.floor(i / axis.length)];
    position.setXY(i, x.at, y.at);
    uv.setXY(i, x.uv, y.uv);
  }
  return plane;
}

// Araç altındaki temas gölgesi ve akşam farlarının asfalttaki izi.
// Tek bir küçük doku, dört araç için de aynı konum matrislerini kullanır.
export function roadLight(evening: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(24, 24);
  ctx.translate(3.25, 2);
  ctx.shadowColor = "rgba(7, 15, 22, 0.75)";
  ctx.shadowBlur = 6;
  ctx.fillStyle = "rgba(7, 15, 22, 0.78)";
  ctx.fillRect(-1.86, -0.78, 3.72, 1.56);
  if (evening) {
    for (const z of [-0.5, 0.5]) {
      const beam = ctx.createLinearGradient(1.86, 0, 6.8, 0);
      beam.addColorStop(0, "rgba(255,244,202,0)");
      beam.addColorStop(0.22, "rgba(255,244,202,0.37)");
      beam.addColorStop(1, "rgba(255,244,202,0)");
      ctx.shadowBlur = 13;
      ctx.shadowColor = "rgba(255,240,198,0.69)";
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(1.86, z);
      ctx.lineTo(6.8, z - 0.86);
      ctx.lineTo(6.8, z + 0.86);
      ctx.fill();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// Akşam lambalarının etrafındaki küçük ışık halkaları.
export function lampGlow() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, "rgba(255,234,187,0.72)");
  glow.addColorStop(0.24, "rgba(255,197,112,0.28)");
  glow.addColorStop(1, "rgba(255,172,95,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const points = [-1, 1].flatMap(s => [
    ...lamps.map(x => new THREE.Vector3(x, 3.06, s * (street + 1.65))),
    ...[-7.6, -2.7, 2.7, 7.6].map(z => new THREE.Vector3(s * 16.45, 0.675, z)),
  ]);
  return { map, geometry: new THREE.BufferGeometry().setFromPoints(points) };
}

export function moveCars(cars: THREE.InstancedMesh, elapsed: number, light: THREE.InstancedMesh, evening: boolean) {
  const matrix = transform;
  for (let i = 0; i < cars.count; i++) {
    const direction = i % 2 === 0 ? 1 : -1;
    const x = ((elapsed * (2.5 + 0.27 * i) + carStarts[i]) % 108) - 54;
    matrix.makeRotationY(direction === 1 ? 0 : Math.PI);
    matrix.setPosition(direction * x, 0, (i < 2 ? -street : street) + direction);
    cars.setMatrixAt(i, matrix);
    light.setMatrixAt(i, matrix);
    lit.copy(paint[i]);
    if (evening) {
      let distance = Infinity;
      for (const lamp of lamps) distance = Math.min(distance, Math.abs(x - lamp));
      const strength = 1 / (1 + distance * distance * 0.64);
      lit.r *= 0.69 + 1.05 * strength;
      lit.g *= 0.78 + 0.58 * strength;
      lit.b *= 0.88 + 0.18 * strength;
    }
    cars.setColorAt(i, lit);
  }
  cars.instanceMatrix.needsUpdate = true;
  light.instanceMatrix.needsUpdate = true;
  cars.instanceColor!.needsUpdate = true;
}
