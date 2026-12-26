import { useSyncExternalStore } from "react";

export type Theme = "sistem" | "acik" | "koyu";
const key = "ai-office-gorunum";

export function readTheme(): Theme {
  const value = localStorage.getItem(key);
  return value === "acik" || value === "koyu" ? value : "sistem";
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(key, theme);
}

// Arayüz tasarımı. Renk modundan bağımsızdır, her tasarımın açık ve koyu hâli vardır (style/themes.css).
export const designs = [
  { id: "cam", name: "Cam ofis", text: "Saydam yüzeyler, zeminde departman ışıkları" },
  { id: "gazete", name: "Gazete", text: "Somon kâğıt, serifli yazı, menü üstte" },
  { id: "terminal", name: "Terminal", text: "Tek genişlikli yazı, kehribar ekran veya yazıcı kâğıdı" },
  { id: "afis", name: "Afiş", text: "Canlı renkler, kalın çizgi, sert gölge" },
  { id: "plan", name: "Plan", text: "Mimari çizim, ızgara zemin, komutlar altta" },
  { id: "kil", name: "Kil", text: "Yuvarlak, kabarık ve yumuşak yüzeyler" },
] as const;
export type Design = (typeof designs)[number]["id"];
const designKey = "ai-office-tasarim";

export function readDesign(): Design {
  const value = localStorage.getItem(designKey);
  return designs.find((item) => item.id === value)?.id ?? "cam";
}

export function applyDesign(design: Design) {
  document.documentElement.dataset.tema = design;
  localStorage.setItem(designKey, design);
}

// Hareket ve cam saydamlığı. Windows'ta bu efektler kapalı olsa da panelde açık kalabilir,
// bu yüzden stil dosyaları medya sorgusuna değil kökteki iki özniteliğe bakar.
export type Effects = "acik" | "sistem" | "kapali";
const effectsKey = "ai-office-efekt";
const stillness = matchMedia("(prefers-reduced-motion: reduce)");
const solidity = matchMedia("(prefers-reduced-transparency: reduce)");
const listeners = new Set<() => void>();

export function readEffects(): Effects {
  const value = localStorage.getItem(effectsKey);
  return value === "sistem" || value === "kapali" ? value : "acik";
}

function refresh() {
  const effects = readEffects();
  const allow = (system: MediaQueryList) => (effects === "acik" || (effects === "sistem" && !system.matches) ? "acik" : "kapali");
  Object.assign(document.documentElement.dataset, { hareket: allow(stillness), cam: allow(solidity) });
  for (const listener of listeners) listener();
}

export function applyEffects(effects: Effects) {
  localStorage.setItem(effectsKey, effects);
  refresh();
}

export function startEffects() {
  refresh();
  stillness.addEventListener("change", refresh);
  solidity.addEventListener("change", refresh);
}

export const isStill = () => document.documentElement.dataset.hareket !== "acik";
export const useStill = () => useSyncExternalStore((listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
}, isStill);
