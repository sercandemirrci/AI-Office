import * as THREE from "three";
import { size } from "./places.ts";

// Ortografik kamera. Fare, dokunma ve klavye aynı hedefleri değiştirir.

const elevationLimits = [(24 * Math.PI) / 180, (74 * Math.PI) / 180] as const;
const edge = 1.76; // Binanın dışında görünen bahçe payı
const wallHeight = 2.75;
// Dikdörtgen kaidenin iki komşu kenarını ekranda aynı uzunlukta gösteren açı.
// Gerçek kat planı, karakterler ve mobilyalar ölçeklenmez.
const width = size[0] + 2 * edge;
const depth = size[1] + 2 * edge;
const corner = Math.atan2(width, depth);
const home = { azimuth: corner, elevation: 34 * Math.PI / 180 };
// Köşe görünümünde ön ve arka uçlar ortada, sağ ve sol uçlar aynı hizada olsun.
// Düşey kenarlar dik kalır. Düz cephelerde kaydırma sıfıra iner.
const slope = (angle: number, tilt: number) =>
  Math.sin(tilt) * Math.sin(2 * angle) / Math.sin(2 * corner) * (width ** 2 - depth ** 2) / (2 * width * depth);
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

interface State {
  x: number;
  z: number;
  azimuth: number;
  elevation: number;
  zoom: number;
}

export class OfficeView {
  readonly now: State = { x: 0, z: 0, zoom: 1, ...home };
  private readonly goal: State = { x: 0, z: 0, zoom: 1, ...home };
  private width = 1;
  private height = 1;
  private smallest = 1;
  private touched = false;
  reduced = false;
  // Sürükleme bitince gelen tıklama seçim sayılmaz.
  dragged = false;

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const fit = this.fit(this.now.azimuth, this.now.elevation);
    this.smallest = fit.zoom;
    if (!this.touched) {
      Object.assign(this.goal, this.fit(this.goal.azimuth, this.goal.elevation));
      Object.assign(this.now, fit);
    } else this.limit();
  }

  // Dik izdüşümde karşılıklı kenarlar eşit kalır. Dönüş boyunca dört köşe,
  // kaide ve arka duvarlar aynı merkez etrafında çerçeveye sığar.
  private fit(azimuth = home.azimuth, elevation = home.elevation): State {
    const [s, c] = [Math.sin(azimuth), Math.cos(azimuth)];
    const across = width * Math.abs(c) + depth * Math.abs(s);
    const shear = slope(azimuth, elevation);
    const height = width * Math.abs(s * Math.sin(elevation) - shear * c)
      + depth * Math.abs(c * Math.sin(elevation) + shear * s) + (wallHeight + 0.55) * Math.cos(elevation);
    const zoom = Math.min(this.width / across, this.height / height) * 0.96;
    const shift = (wallHeight - 0.55) / (2 * Math.tan(elevation));
    return { x: size[0] / 2 - shift * s, z: size[1] / 2 - shift * c, azimuth, elevation, zoom };
  }

  private limit() {
    this.goal.x = clamp(this.goal.x, 0, size[0]);
    this.goal.z = clamp(this.goal.z, 0, size[1]);
    this.goal.zoom = clamp(this.goal.zoom, this.smallest * 0.85, Math.max(this.smallest * 9, 220));
    this.goal.elevation = clamp(this.goal.elevation, ...elevationLimits);
  }

  reset() {
    Object.assign(this.goal, this.fit());
    // Kısa yoldan başlangıç açısına döner.
    this.goal.azimuth = home.azimuth + Math.round((this.now.azimuth - home.azimuth) / (Math.PI * 2)) * Math.PI * 2;
    this.smallest = this.goal.zoom;
    this.touched = false;
  }

  pan(dx: number, dy: number) {
    const { azimuth, elevation, zoom } = this.goal;
    const [s, c] = [Math.sin(azimuth), Math.cos(azimuth)];
    const across = dx / zoom;
    const along = (dy + slope(azimuth, elevation) * dx) / zoom / Math.sin(elevation);
    this.goal.x -= across * c + along * s;
    this.goal.z -= -across * s + along * c;
    this.touched = true;
    this.limit();
  }

  // Yakınlaşırken imlecin altındaki nokta yerinde kalır.
  zoom(factor: number, atX = this.width / 2, atY = this.height / 2) {
    const before = this.goal.zoom;
    this.goal.zoom *= factor;
    this.limit();
    const k = this.goal.zoom / before - 1;
    this.pan(-(atX - this.width / 2) * k, -(atY - this.height / 2) * k);
  }

  turnSide(direction: 1 | -1) {
    // Komşu köşeler π/2 aralıklı değildir. Serbest dönüşten de sıradakine geçilir.
    const angle = this.goal.azimuth;
    const distances = [corner, -corner].map((base) => {
      const delta = direction * (base - angle);
      const positive = delta - Math.floor(delta / Math.PI) * Math.PI;
      return positive < 1e-6 ? Math.PI : positive;
    });
    this.rotate(direction * Math.min(...distances));
  }

  rotate(turn: number, tilt = 0) {
    this.goal.azimuth += turn;
    this.goal.elevation = clamp(this.goal.elevation + tilt, ...elevationLimits);
    if (!this.touched) {
      Object.assign(this.goal, this.fit(this.goal.azimuth, this.goal.elevation));
      this.smallest = this.goal.zoom;
    }
  }

  visit(index: number) {
    const x = index % 2 ? 0 : size[0], z = index < 3 ? 0 : size[1];
    const angle = Math.atan2(x-size[0]/2,z-size[1]/2);
    this.goal.azimuth = angle + Math.round((this.now.azimuth-angle)/(2*Math.PI))*2*Math.PI;
    this.goal.elevation = 35*Math.PI/180;
    this.goal.zoom = this.smallest*1.15;
    this.touched = true;
    this.goal.x=x; this.goal.z=z;
    this.limit();
  }

  focus(x: number, z: number) {
    this.goal.x = x;
    this.goal.z = z;
    this.goal.zoom = Math.max(this.goal.zoom, this.smallest * 2.1);
    this.touched = true;
    this.limit();
  }

  // Değişiklik olduysa true döner.
  update(camera: THREE.OrthographicCamera, delta: number): boolean {
    const amount = this.reduced ? 1 : 1 - Math.exp(-delta * 9);
    let moved = false;
    for (const name of ["x", "z", "azimuth", "elevation", "zoom"] as const) {
      const gap = this.goal[name] - this.now[name];
      if (Math.abs(gap) < 1e-5 * Math.max(1, Math.abs(this.goal[name]))) this.now[name] = this.goal[name];
      else {
        this.now[name] += gap * amount;
        moved = true;
      }
    }
    if (!this.touched) Object.assign(this.now, this.fit(this.now.azimuth, this.now.elevation));
    const { x, z, azimuth, elevation, zoom } = this.now;
    const reach = 60;
    camera.position.set(x + Math.sin(azimuth) * Math.cos(elevation) * reach, Math.sin(elevation) * reach, z + Math.cos(azimuth) * Math.cos(elevation) * reach);
    camera.near = 1;
    camera.far = 140;
    camera.zoom = zoom;
    camera.lookAt(x, 0, z);
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[1] = slope(azimuth, elevation) * camera.projectionMatrix.elements[5];
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
    return moved;
  }

  // Kameranın arkasında kaldığı dış duvarlar gizlenir, içerisi hep görünür.
  walls() {
    const [s, c] = [Math.sin(this.now.azimuth), Math.cos(this.now.azimuth)];
    return { k: c > -0.03, g: c < 0.03, b: s > -0.03, d: s < 0.03 };
  }

  // Fare: sol tuş kaydırır, sağ tuş veya Shift döndürür, tekerlek yakınlaştırır. Dokunma: bir parmak kaydırır, iki parmak yakınlaştırır ve döndürür.
  listen(element: HTMLElement, changed: () => void): () => void {
    const pointers = new Map<number, { x: number; y: number }>();
    let travelled = 0;
    let turning = false;
    const down = (event: PointerEvent) => {
      if ((event.target as Element).closest("button")) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        travelled = 0;
        this.dragged = false;
        turning = event.button !== 0 || event.shiftKey;
      }
    };
    const move = (event: PointerEvent) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const next = { x: event.clientX, y: event.clientY };
      const [dx, dy] = [next.x - last.x, next.y - last.y];
      travelled += Math.abs(dx) + Math.abs(dy);
      if (travelled > 5 && !this.dragged) {
        this.dragged = true;
        element.setPointerCapture(event.pointerId);
      }
      if (pointers.size === 2) {
        const other = [...pointers].find(([id]) => id !== event.pointerId)![1];
        const span = (p: { x: number; y: number }) => Math.hypot(p.x - other.x, p.y - other.y);
        const angle = (p: { x: number; y: number }) => Math.atan2(p.y - other.y, p.x - other.x);
        const box = element.getBoundingClientRect();
        this.zoom(span(next) / Math.max(1, span(last)), (next.x + other.x) / 2 - box.left, (next.y + other.y) / 2 - box.top);
        const turn = angle(next) - angle(last);
        this.rotate(Math.atan2(Math.sin(turn), Math.cos(turn)));
        this.pan(dx / 2, dy / 2);
      } else if (this.dragged) {
        if (turning) this.rotate(-dx * 0.006, dy * 0.004);
        else this.pan(dx, dy);
      }
      pointers.set(event.pointerId, next);
      changed();
    };
    const up = (event: PointerEvent) => pointers.delete(event.pointerId);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const amount = event.deltaMode === 1 ? event.deltaY * 30 : event.deltaY;
      this.zoom(Math.exp(-clamp(amount, -240, 240) * 0.0016), event.clientX - box.left, event.clientY - box.top);
      changed();
    };
    const menu = (event: Event) => event.preventDefault();
    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", up);
    element.addEventListener("wheel", wheel, { passive: false });
    element.addEventListener("contextmenu", menu);
    return () => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", up);
      element.removeEventListener("pointercancel", up);
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("contextmenu", menu);
    };
  }
}
