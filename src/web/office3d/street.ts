import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { dressPerson } from "./crowd.ts";

type XYZ = [number, number, number];
const iron = 0x273c40,
  oak = 0xb77748,
  steel = 0x889999;
const up = new THREE.Vector3(0, 1, 0);

// Bir mobilyanın parçalarını renkleriyle tek çizimde birleştir.
class Parts {
  items: THREE.BufferGeometry[] = [];
  add(shape: THREE.BufferGeometry, color: number, at: XYZ) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    g.translate(...at);
    g.deleteAttribute("uv");
    const { count } = g.attributes.position;
    const data = new Float32Array(count * 3);
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) c.toArray(data, 3 * i);
    g.setAttribute("color", new THREE.BufferAttribute(data, 3));
    this.items.push(g);
  }
  box(at: XYZ, size: XYZ, color: number, radius = 0) {
    this.add(radius ? new RoundedBoxGeometry(...size, 1, radius) : new THREE.BoxGeometry(...size), color, at);
  }
  rod(start: XYZ, end: XYZ, radius: number, color = iron) {
    const a = new THREE.Vector3(...start),
      b = new THREE.Vector3(...end);
    const axis = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(radius, radius, axis.length(), 7);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()));
    this.add(g, color, a.lerp(b, 0.5).toArray());
  }
  build() {
    const g = mergeGeometries(this.items);
    this.items.forEach((item) => item.dispose());
    return g;
  }
}

function plant(p: Parts, x: number, y: number, z: number, scale: number) {
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4,
      r = (i % 5) * 0.043 * scale;
    const leaf = new THREE.SphereGeometry(1, 5, 3)
      .scale(0.047 * scale, 0.16 * scale, 0.023 * scale)
      .rotateZ(-0.27 - (r * 5) / scale)
      .rotateY(-a);
    p.add(leaf, [0x346148, 0x598345, 0x8baf58][i % 3], [x + r * Math.cos(a), y + 0.12 * scale, z + r * Math.sin(a)]);
  }
}

export function furniture(kind: string) {
  const p = new Parts();
  if (kind === "bench") {
    for (const x of [-0.54, 0.54]) {
      for (const z of [-0.18, 0.18]) p.rod([x, 0.025, z], [x, 0.45, z * 0.83], 0.032);
      p.rod([x, 0.4, -0.19], [x, 0.4, 0.21], 0.034);
      p.rod([x, 0.39, -0.19], [x, 0.87, -0.265], 0.029);
      p.rod([x, 0.44, 0.18], [x, 0.65, 0.18], 0.021);
      p.rod([x, 0.65, 0.18], [x, 0.65, -0.23], 0.022);
    }
    for (let i = 0; i < 5; i++)
      p.box([0, 0.457, -0.188 + i * 0.097], [1.46, 0.05, 0.087], i % 2 ? oak : 0xc58b59, 0.009);
    for (let i = 0; i < 3; i++) p.box([0, 0.57 + i * 0.122, -0.18 - i * 0.022], [1.46, 0.108, 0.047], oak, 0.009);
  } else if (kind === "table") {
    p.add(new THREE.CylinderGeometry(0.2, 0.24, 0.05, 16), iron, [0, 0.025, 0]);
    p.rod([0, 0, 0], [0, 0.73, 0], 0.055);
    p.add(new THREE.CylinderGeometry(0.37, 0.36, 0.055, 24), 0xdba978, [0, 0.74, 0]);
    for (const s of [-1, 1]) {
      const x = 0.64 * s;
      for (const dx of [-0.14, 0.14])
        for (const z of [-0.14, 0.14]) p.rod([x + dx, 0.01, z], [x + 0.79 * dx, 0.43, 0.8 * z], 0.018);
      p.box([x, 0.44, 0], [0.38, 0.055, 0.39], 0x418080, 0.022);
      for (const z of [-0.14, 0.14]) p.rod([x + 0.16 * s, 0.44, z], [x + 0.21 * s, 0.8, z], 0.016);
      p.box([x + 0.2 * s, 0.75, 0], [0.048, 0.15, 0.4], 0x418080, 0.018);
      p.add(new THREE.CylinderGeometry(0.049, 0.039, 0.078, 12), 0xfff7e7, [0.2 * s, 0.808, 0.08 * s]);
      p.add(new THREE.CircleGeometry(0.041, 12).rotateX(-Math.PI / 2), 0x523527, [0.2 * s, 0.849, 0.08 * s]);
    }
    p.add(new THREE.CylinderGeometry(0.075, 0.055, 0.118, 12), 0xaf5c3f, [0, 0.826, 0]);
    plant(p, 0, 0.88, 0, 0.38);
  } else {
    p.box([0, 0.24, 0], [1.36, 0.43, 0.46], 0x7f6250, 0.035);
    for (const z of [-0.232, 0.232])
      for (let i = 0; i < 4; i++) p.box([0, 0.105 + i * 0.096, z], [1.36, 0.083, 0.024], oak);
    p.box([0, 0.453, 0], [1.29, 0.02, 0.398], 0x513a2d);
    for (const x of [-0.54, -0.28, 0, 0.28, 0.54]) {
      plant(p, x, 0.458, 0, 0.91);
      for (let n = 0; n < 4; n++)
        p.add(new THREE.IcosahedronGeometry(0.044), x === 0 ? 0xffcf83 : 0xe77b66, [
          x + 0.07 * Math.cos(n * 2),
          0.694 + n * 0.019,
          0.09 * Math.sin(n * 2),
        ]);
    }
  }
  return p.build();
}

function bicycle() {
  const p = new Parts(),
    paint = 0xc75c33;
  const axle: XYZ = [0, 0.305, 0.15];
  for (const z of [-0.42, 0.605]) {
    p.add(new THREE.TorusGeometry(0.28, 0.023, 6, 32).rotateY(Math.PI / 2), 0x253037, [0, 0.305, z]);
    p.add(new THREE.TorusGeometry(0.255, 0.009, 5, 28).rotateY(Math.PI / 2), steel, [0, 0.305, z]);
    for (let i = 0; i < 8; i++)
      p.rod(
        [0, 0.305, z],
        [0, 0.305 + 0.255 * Math.sin((i * Math.PI) / 4), z + 0.255 * Math.cos((i * Math.PI) / 4)],
        0.004,
        steel,
      );
    for (const x of [-0.047, 0.047]) p.rod([x, 0.305, z], [x, 0.7, z < 0 ? 0 : 0.475], 0.013);
  }
  p.rod([0, 0.305, -0.42], axle, 0.022, paint);
  p.rod([0, 0.76, 0], axle, 0.026, paint);
  p.rod([0, 0.7, 0], [0, 0.695, 0.475], 0.02, paint);
  p.rod(axle, [0, 0.695, 0.475], 0.028, paint);
  p.rod([0, 0.695, 0.475], [0, 1.01, 0.462], 0.018);
  p.rod([-0.27, 1.01, 0.462], [0.27, 1.01, 0.462], 0.017);
  p.box([0, 0.755, 0], [0.17, 0.06, 0.23], iron, 0.028);
  p.box([0, 0.9, 0.494], [0.068, 0.065, 0.052], 0xffe0a0, 0.013);
  return p.build();
}

export function streetLife(gltf: GLTF) {
  const group = new THREE.Group();
  const bike = new THREE.Mesh(bicycle(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.57 }));
  const crank = new Parts();
  for (const side of [-1, 1]) {
    crank.rod([0, 0, 0], [0.09 * side, 0, 0.14 * side], 0.012, steel);
    crank.box([0.12 * side, 0, 0.14 * side], [0.085, 0.018, 0.024], iron);
  }
  const pedals = new THREE.Mesh(crank.build(), bike.material);
  pedals.position.set(0, 0.305, 0.15);
  bike.add(pedals);
  const shadow = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!,
    gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  gradient.addColorStop(0, "rgba(18,20,27,.65)");
  gradient.addColorStop(1, "rgba(18,20,27,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const shade = new THREE.MeshBasicMaterial({
    transparent: true,
    map: new THREE.CanvasTexture(canvas),
    depthWrite: false,
  });
  const people = [
    [-8, 11.64, 1.22],
    [12, -11.68, -1.37],
    [5, 11.22, 3.1],
    [-4, -16.98, 1.13],
  ].map(([start, z, speed], i) => {
    const rider = i === 2;
    const body = new THREE.Group();
    const rig = dressPerson(gltf, body, "yedek-" + (i + 1), false);
    const mixer = new THREE.AnimationMixer(body);
    const clip = THREE.AnimationClip.findByName(gltf.animations, rider ? "pedal" : "yuru");
    if (!clip) throw new Error("Sokak hareketi bulunamadı.");
    const movement = mixer.clipAction(clip).play();
    movement.timeScale = rider ? 1 : Math.abs(speed) / 1.42;

    if (rider) body.add(bike);
    const foot = new THREE.Mesh(shadow, shade);
    foot.position.y = 0.012;
    foot.scale.set(0.85, 1, rider ? 2 : 1.13);
    body.add(foot);
    body.rotation.y = (Math.sign(speed) * Math.PI) / 2;
    group.add(body);
    return { body, rig, mixer, start, z, speed, phase: rider ? 0 : i * 0.16 };
  });
  group.traverse((o) => {
    o.raycast = () => {};
  });
  const lamps = [-21, -12, -4, 4, 12, 21];
  const bounds = new THREE.Sphere(new THREE.Vector3(), 1.25);
  const clip = new THREE.Frustum(),
    matrix = new THREE.Matrix4();
  function update(t: number, night: boolean, camera: THREE.Camera) {
    clip.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    pedals.rotation.x = t * 2 * Math.PI;
    for (const { body, rig, mixer, start, z, speed, phase } of people) {
      const x = ((start + 42 + ((t * speed) % 84) + 84) % 84) - 42;
      body.position.set(x, 0, z);
      bounds.center.set(x, 0.85, z);
      group.localToWorld(bounds.center);
      body.visible = clip.intersectsSphere(bounds);
      if (!body.visible) continue;
      mixer.setTime(t + phase);
      // Akşam, en yakın sokak lambasının altından geçerken giysiler de aydınlanır.
      let diff = Infinity;
      if (night) for (const lamp of lamps) diff = Math.min(diff, Math.abs(lamp - x));
      const k = night ? 0.27 + 0.43 / (1 + diff * diff * 0.38) : 0.98;
      rig.material.color.setRGB(k, k * 0.98, night ? k * 0.91 + 0.068 : k * 0.98);
    }
    bike.material.color.setScalar(night ? 0.47 : 1);
  }
  return {
    group,
    update,
    dispose() {
      for (const { mixer, rig } of people) {
        mixer.stopAllAction();
        rig.dispose();
      }
      pedals.geometry.dispose();
      bike.geometry.dispose();
      bike.material.dispose();
      shadow.dispose();
      shade.map?.dispose();
      shade.dispose();
    },
  };
}
