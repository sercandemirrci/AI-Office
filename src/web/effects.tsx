import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { isStill } from "./theme.ts";

// Zemindeki ışıklar ofisin planıdır: her departmanın ışığı kendi köşesinde durur, orada çalışan varsa parlar.
export function Lights() {
  return (
    <div className="lights" aria-hidden="true">
      {["yazilim", "yonetim", "tasarim", "pazarlama"].map((room) => <i key={room} data-room={room} />)}
    </div>
  );
}

export function useRoomLights(rooms: string[]) {
  const text = [...new Set(rooms)].sort().join(" ");
  useEffect(() => {
    document.documentElement.dataset.calisan = text;
    return () => { delete document.documentElement.dataset.calisan; };
  }, [text]);
}

// İmlecin cam yüzeydeki yansıması. Tek dinleyici bütün kartlara yeter.
export function useReflection() {
  useEffect(() => {
    if (!matchMedia("(hover: hover)").matches) return;
    const move = (event: PointerEvent) => {
      const pane = (event.target as Element).closest?.<HTMLElement>(".card, .room-tile, .person");
      if (!pane) return;
      const box = pane.getBoundingClientRect();
      pane.style.setProperty("--mx", `${event.clientX - box.left}px`);
      pane.style.setProperty("--my", `${event.clientY - box.top}px`);
    };
    document.addEventListener("pointermove", move, { passive: true });
    return () => document.removeEventListener("pointermove", move);
  }, []);
}

// Yeri değişen kart eski yerinden yenisine kayar. Konum yerleşimden okunur, süren animasyonlar ölçümü bozmaz.
export function useGlide(container: RefObject<HTMLElement | null>) {
  const places = useRef(new Map<string, [number, number]>());
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const next = new Map<string, [number, number]>();
    const moved: [HTMLElement, number, number][] = [];
    for (const item of root.querySelectorAll<HTMLElement>("[data-glide]")) {
      let [x, y] = [0, 0];
      for (let node: HTMLElement | null = item; node && node !== root; node = node.offsetParent as HTMLElement | null) {
        x += node.offsetLeft;
        y += node.offsetTop;
      }
      const id = item.dataset.glide!;
      const before = places.current.get(id);
      next.set(id, [x, y]);
      if (before && Math.hypot(before[0] - x, before[1] - y) > 2) moved.push([item, before[0] - x, before[1] - y]);
    }
    places.current = next;
    if (isStill()) return;
    for (const [item, x, y] of moved) {
      item.animate([{ transform: `translate(${x}px, ${y}px)`, opacity: 1, zIndex: 3 }, { transform: "none", opacity: 1, zIndex: 3 }], { duration: 560, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
  });
}
