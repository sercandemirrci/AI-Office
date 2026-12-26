import * as THREE from "three";
import { groundLevel } from "./neighborhood.ts";

// Çevre modeli içindeki bağımsız yapı ve ağaçları kendi merkezlerine taşı.
// Malzeme ile her iki zaman diliminin gölge ve pencere renkleri korunur.
function sample(block: THREE.BufferGeometry, x: number, z: number, w: number, d: number) {
  const pos = block.getAttribute("position"),
    color = block.getAttribute("color");
  const src = block.getIndex()!;
  const coords: number[] = [],
    shades: number[] = [],
    indices: number[] = [];
  const seen = new Map<number, number>();
  const inside = (i: number) => Math.abs(pos.getX(i) - x) < w && Math.abs(pos.getZ(i) - z) < d;
  for (let i = 0; i < src.count; i += 3) {
    if (!inside(src.getX(i)) || !inside(src.getX(i + 1)) || !inside(src.getX(i + 2))) continue;
    for (let j = i; j < i + 3; j++) {
      const n = src.getX(j);
      if (!seen.has(n)) {
        seen.set(n, seen.size);
        coords.push(pos.getX(n) - x, pos.getY(n), pos.getZ(n) - z);
        shades.push(color.getX(n), color.getY(n), color.getZ(n));
      }
      indices.push(seen.get(n)!);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(coords, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(shades, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

export function parcels() {
  const places: { type: number; x: number; z: number; scale: number; turn: number }[] = [];
  let seed = 421;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const plant = (x: number, z: number, k = 1) =>
    places.push({ type: 2, x, z, scale: k * (0.75 + random() * 0.37), turn: random() * Math.PI * 2 });
  function lot(x: number, z: number) {
    const park = random() < 0.26;
    if (!park)
      places.push({
        type: random() < 0.55 ? 1 : 0,
        x,
        z,
        scale: 0.68 + random() * 0.21,
        turn: random() < 0.5 ? 0 : Math.PI,
      });
    else for (const dx of [-1.65, 1.65]) for (const dz of [-2, 1.6]) plant(x + dx, z + dz, 1.28);
    plant(x - 4.35, z - 2 + random() * 3);
    plant(x + 1.2, z + 4.45, 0.83);
  }
  for (const sign of [-1, 1]) {
    for (const side of [-1, 1]) {
      for (const x of [21.6, 25, 28.7]) plant(side * x, sign * 10.25, 0.87);
      for (const x of [18, 22.3, 26.7, 30.3]) plant(side * x, sign * 18.45, 0.88);
      for (const x of [12.1, 24.5]) plant(side * x, sign * 22.3);
      for (const x of [1.7, 6, 10.8, 14.5, 18.9, 23.6, 28.7]) plant(side * x, sign * (29.85 + random() * 1.35), 1.04);
      lot(side * 29, sign * 24);
      for (let x = 36; x <= 91; x += 10) for (const z of [5.15, 23.2]) lot(side * x, sign * z);
    }
    for (let z = 36; z <= 91; z += 10) for (let x = -85; x <= 85; x += 10) lot(x, sign * z);
  }
  return places;
}

// Her kamera değişiminde yalnız görüş hacmindeki örnekleri üç çizim grubuna al.
export function outskirts(block: THREE.BufferGeometry, evening: boolean) {
  const models = [
    sample(block, 23.76, -5.4, 3.56, 4.33),
    sample(block, 26.34, 5, 4.28, 4.91),
    sample(block, 19.16, -0.5, 1.17, 1.39),
  ];
  const all = parcels().map((p) => {
    const matrix = new THREE.Matrix4()
      .makeRotationY(p.turn)
      .scale(new THREE.Vector3(p.scale, p.scale, p.scale))
      .setPosition(p.x, 0, p.z);
    const sphere = models[p.type].boundingSphere!.clone().applyMatrix4(matrix);
    sphere.center.add(new THREE.Vector3(12, groundLevel, 8.1));
    sphere.radius += 1;
    return { ...p, matrix, sphere };
  });
  const surface = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
  const base = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  gradient.addColorStop(0, "#071518e0");
  gradient.addColorStop(0.65, "#0b1a2480");
  gradient.addColorStop(1, "#0b1a2400");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(canvas);
  const shade = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    opacity: evening ? 0.67 : 0.77,
  });
  const group = new THREE.Group();
  const meshes = [...models, base].map((geometry, i) => {
    const item = new THREE.InstancedMesh(geometry, i === 3 ? shade : surface, all.length);
    item.frustumCulled = false;
    item.raycast = () => {};
    item.count = 0;
    group.add(item);
    return item;
  });
  const clip = new THREE.Matrix4(),
    last = new THREE.Matrix4(),
    frustum = new THREE.Frustum(),
    stamp = new THREE.Matrix4();
  return {
    group,
    update(camera: THREE.Camera) {
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (clip.equals(last)) return;
      last.copy(clip);
      frustum.setFromProjectionMatrix(clip);
      for (const mesh of meshes) mesh.count = 0;
      const shadow = meshes[3];
      for (const lot of all) {
        if (!frustum.intersectsSphere(lot.sphere)) continue;
        const item = meshes[lot.type];
        item.setMatrixAt(item.count++, lot.matrix);
        const width = lot.scale * (lot.type === 2 ? 3.3 : 13);
        stamp.makeScale(width, 1, width).setPosition(lot.x + (evening ? 0 : 0.6), 0.009, lot.z + (evening ? 0 : 0.4));
        shadow.setMatrixAt(shadow.count++, stamp);
      }
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.dispose();
        mesh.geometry.dispose();
      }
      surface.dispose();
      shade.dispose();
      map.dispose();
    },
  };
}
