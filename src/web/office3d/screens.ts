import * as THREE from "three";
import { screens } from "./building.ts";

// Masa ekranları temsili, duvar panoları etkin projenin görevlerinden güncellenir.
const tile = 256;
const columns = 4;
const kinds = ["kod", "terminal", "tuval", "grafik", "tablo", "plan", "belge", "pano", "karsilama"];

type Draw = (c: CanvasRenderingContext2D, random: () => number) => void;
const bars = (c: CanvasRenderingContext2D, colors: string[], random: () => number, indent: boolean) => {
  // Satırlar karonun boyuna tam böldüğü için kayarken ek yeri görünmez.
  for (let row = 0; row < 16; row += 1) {
    let x = 34 + (indent ? [0, 14, 28, 28, 42, 28, 14, 0][row % 8]! : 0);
    const words = 2 + Math.floor(random() * 4);
    for (let i = 0; i < words && x < 220; i += 1) {
      const width = 12 + random() * 40;
      c.fillStyle = colors[Math.floor(random() * colors.length)]!;
      c.fillRect(x, row * 16 + 5, width, 6);
      x += width + 7;
    }
  }
};

const draws: Record<string, Draw> = {
  kod(c, random) {
    c.fillStyle = "#10222b";
    c.fillRect(0, 0, tile, tile);
    c.fillStyle = "#17303b";
    c.fillRect(0, 0, 24, tile);
    bars(c, ["#7fd0de", "#f3b765", "#c8d8da", "#8fd6a5", "#e98f78", "#8ba3aa"], random, true);
  },
  terminal(c, random) {
    c.fillStyle = "#0c1518";
    c.fillRect(0, 0, tile, tile);
    bars(c, ["#8fd6a5", "#8fd6a5", "#6d8589", "#c8d8da"], random, false);
  },
  tuval(c) {
    c.fillStyle = "#e6e4de";
    c.fillRect(0, 0, tile, tile);
    c.fillStyle = "#2b3539";
    c.fillRect(0, 0, 30, tile);
    c.fillRect(214, 0, 42, tile);
    c.fillStyle = "#fbfaf6";
    c.fillRect(44, 24, 156, 208);
    c.fillStyle = "#cc6b4b";
    c.fillRect(56, 36, 132, 74);
    c.fillStyle = "#f4d9a8";
    c.beginPath();
    c.arc(150, 74, 24, 0, Math.PI * 2);
    c.fill();
    ["#24414a", "#dca23c", "#2f7f91"].forEach((color, i) => {
      c.fillStyle = color;
      c.fillRect(56 + i * 46, 122, 40, 40);
    });
    c.fillStyle = "#9aa7a9";
    for (let i = 0; i < 4; i += 1) c.fillRect(56, 176 + i * 12, i === 3 ? 70 : 132, 5);
    ["#cc6b4b", "#dca23c", "#2f7f91", "#4f8062", "#70569a"].forEach((color, i) => {
      c.fillStyle = color;
      c.fillRect(224, 24 + i * 26, 22, 18);
    });
  },
  grafik(c) {
    c.fillStyle = "#fbfaf6";
    c.fillRect(0, 0, tile, tile);
    c.fillStyle = "#24414a";
    c.fillRect(0, 0, tile, 26);
    ["#dca23c", "#2f7f91", "#cc6b4b"].forEach((color, i) => {
      c.fillStyle = "#efeae0";
      c.fillRect(16 + i * 78, 40, 68, 40);
      c.fillStyle = color;
      c.fillRect(24 + i * 78, 50, 34, 9);
    });
    [52, 74, 60, 96, 84, 118, 106].forEach((height, i) => {
      c.fillStyle = i === 5 ? "#cc6b4b" : "#dca23c";
      c.fillRect(24 + i * 31, 236 - height, 20, height);
    });
    c.strokeStyle = "#2f7f91";
    c.lineWidth = 4;
    c.beginPath();
    [186, 168, 172, 140, 146, 112, 104].forEach((y, i) => (i ? c.lineTo(34 + i * 31, y) : c.moveTo(34, y)));
    c.stroke();
  },
  tablo(c, random) {
    c.fillStyle = "#fbfaf6";
    c.fillRect(0, 0, tile, tile);
    c.fillStyle = "#4f8062";
    c.fillRect(0, 0, tile, 24);
    for (let row = 0; row < 13; row += 1) {
      if (row % 2) {
        c.fillStyle = "#eef2ec";
        c.fillRect(0, 34 + row * 17, tile, 17);
      }
      for (let i = 0; i < 5; i += 1) {
        c.fillStyle = i === 4 && random() > 0.5 ? "#4f8062" : "#a3aeae";
        c.fillRect(12 + i * 49, 39 + row * 17, 18 + random() * 18, 6);
      }
    }
  },
  plan(c, random) {
    c.fillStyle = "#f4efe5";
    c.fillRect(0, 0, tile, tile);
    c.fillStyle = "#24414a";
    c.fillRect(0, 0, tile, 28);
    for (let i = 0; i < 7; i += 1) {
      c.fillStyle = ["#4f8062", "#2f7f91", "#cc6b4b", "#dca23c"][i % 4]!;
      c.fillRect(24 + i * 22 + random() * 10, 46 + i * 28, 64 + random() * 34, 14);
    }
  },
  belge(c, random) {
    c.fillStyle = "#dfe5e5";
    c.fillRect(0, 0, tile, tile);
    c.fillStyle = "#ffffff";
    c.fillRect(40, 14, 176, 242);
    c.fillStyle = "#24414a";
    c.fillRect(58, 34, 96, 12);
    c.fillStyle = "#a3aeae";
    for (let i = 0; i < 13; i += 1) c.fillRect(58, 62 + i * 14, i % 5 === 4 ? 70 : 120 + random() * 20, 5);
  },
  pano(c) {
    c.fillStyle = "#2a2140";
    c.fillRect(0, 0, tile, tile);
    ["#9ad1c9", "#f6d55c", "#e98f78"].forEach((color, column) => {
      c.fillStyle = "#3a2f57";
      c.fillRect(16 + column * 78, 34, 68, 206);
      for (let i = 0; i < 4 - column; i += 1) {
        c.fillStyle = color;
        c.fillRect(24 + column * 78, 46 + i * 44, 52, 34);
      }
    });
    c.fillStyle = "#ffffff";
    c.fillRect(16, 14, 90, 9);
  },
  karsilama(c) {
    const sky = c.createLinearGradient(0, 0, 0, tile);
    sky.addColorStop(0, "#3a5f97");
    sky.addColorStop(1, "#8fb6d6");
    c.fillStyle = sky;
    c.fillRect(0, 0, tile, tile);
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(128, 104, 34, 0, Math.PI * 2);
    c.fill();
    c.fillRect(78, 160, 100, 12);
    c.fillRect(98, 184, 60, 8);
  },
};

function atlas(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = tile * columns;
  const context = canvas.getContext("2d")!;
  kinds.forEach((kind, i) => {
    let seed = i * 7919 + 17;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    context.save();
    context.translate((i % columns) * tile, Math.floor(i / columns) * tile);
    context.beginPath();
    context.rect(0, 0, tile, tile);
    context.clip();
    draws[kind]!(context, random);
    context.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

export class Screens {
  readonly mesh: THREE.InstancedMesh;
  private readonly power: THREE.InstancedBufferAttribute;
  private readonly time = { value: 0 };
  private readonly targets = new Float32Array(screens.length);

  constructor() {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const place = new Float32Array(screens.length * 3);
    this.power = new THREE.InstancedBufferAttribute(new Float32Array(screens.length), 1);
    this.power.setUsage(THREE.DynamicDrawUsage);
    const material = new THREE.MeshBasicMaterial({ map: atlas() });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.saat = this.time;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 yer;\nattribute float guc;\nvarying vec3 vYer;\nvarying float vGuc;\nvarying vec2 vEkran;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvYer = yer;\nvGuc = guc;\nvEkran = uv;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float saat;\nvarying vec3 vYer;\nvarying float vGuc;\nvarying vec2 vEkran;")
        .replace(
          "#include <map_fragment>",
          `vec2 nokta = vec2(vEkran.x, fract(vEkran.y - vYer.z * saat));
          // Karonun kenarındaki yarım piksel komşu çizime taşmaz.
          nokta = clamp(nokta, 0.004, 0.996);
          vec4 cizim = texture2D(map, (vYer.xy + vec2(nokta.x, nokta.y)) / ${columns}.0);
          float parilti = 0.018 + 0.03 * smoothstep(0.0, 1.0, vEkran.x + vEkran.y - 0.6);
          diffuseColor.rgb = mix(vec3(0.010, 0.016, 0.018) + parilti, cizim.rgb * 1.05, vGuc);`,
        );
    };
    this.mesh = new THREE.InstancedMesh(geometry, material, screens.length);
    const spot = new THREE.Object3D();
    spot.rotation.order = "YXZ";
    screens.forEach((screen, i) => {
      spot.position.set(...screen.at);
      spot.rotation.set((screen.tilt * Math.PI) / 180, (screen.face * Math.PI) / 180, 0);
      spot.scale.set(screen.size[0], screen.size[1], 1);
      spot.updateMatrix();
      this.mesh.setMatrixAt(i, spot.matrix);
      const kind = kinds.indexOf(screen.kind);
      const scroll = screen.kind === "kod" ? 0.02 : screen.kind === "terminal" ? 0.05 : 0;
      place.set([kind % columns, columns - 1 - Math.floor(kind / columns), scroll], i * 3);
    });
    geometry.setAttribute("yer", new THREE.InstancedBufferAttribute(place, 3));
    geometry.setAttribute("guc", this.power);
    this.mesh.frustumCulled = false;
  }

  board(text:string) {
    const map=(this.mesh.material as THREE.MeshBasicMaterial).map!;
    const ctx=(map.image as HTMLCanvasElement).getContext("2d")!;
    for(const name of ["pano","karsilama"]){
      const i=kinds.indexOf(name);
      ctx.save();
      ctx.translate(i%columns*tile,Math.floor(i/columns)*tile);
      ctx.fillStyle="#102f3a";ctx.fillRect(0,0,tile,tile);
      ctx.fillStyle="#75e5c2";ctx.font="bold 26px sans-serif";ctx.fillText("PROJE",17,43);
      ctx.fillStyle="#fff";ctx.font="bold 30px sans-serif";
      text.split("\n").forEach((line,row)=>ctx.fillText(line,17,91+row*44,220));
      ctx.restore();
    }
    map.needsUpdate=true;
  }

  // on: ekranı yanan koltuk ve odalar
  set(on: Set<string>, instant: boolean) {
    screens.forEach((screen, i) => {
      this.targets[i] = screen.size[0]>1.1 || (screen.seat && on.has(screen.seat)) ? 1 : 0;
      if (instant) this.power.setX(i, this.targets[i]!);
    });
    this.power.needsUpdate = true;
  }

  update(delta: number) {
    this.time.value += delta;
    for (let i = 0; i < screens.length; i += 1) {
      const value = this.power.getX(i);
      if (value === this.targets[i]) continue;
      const step = Math.min(1, delta * 5);
      const next = value + (this.targets[i]! - value) * step;
      this.power.setX(i, Math.abs(next - this.targets[i]!) < 0.01 ? this.targets[i]! : next);
      this.power.needsUpdate = true;
    }
  }

  dispose() {
    (this.mesh.material as THREE.MeshBasicMaterial).map?.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}
