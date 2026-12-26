import { useMemo, useSyncExternalStore } from "react";

export const screens = {
  genel: "Genel bakış", ceo:"CEO paneli", surumler:"Sürümler", arastirma:"Araştırma", ofis: "Ofis", gorevler: "Görevler", zamanlama: "Zamanlama", gorusme: "Görüşme", toplantilar: "Toplantılar", araclar: "Araçlar", ajanlar: "Ajanlar", projeler: "Projeler",
  hafiza: "Hafıza", arsiv: "Arşiv", onaylar: "Onaylar", bildirimler: "Bildirimler", kullanim: "Kullanım ve hesap", ayarlar: "Ayarlar",
} as const;
export type Screen = keyof typeof screens;

// Menüdeki sıra ve öbekler
export const menu: { title: string; items: Screen[] }[] = [
  { title: "Çalışma", items: ["genel", "ceo", "ofis", "gorevler", "zamanlama", "gorusme", "toplantilar", "araclar","arastirma"] },
  { title: "Kayıtlar", items: ["ajanlar", "projeler","surumler", "hafiza", "arsiv"] },
  { title: "Denetim", items: ["onaylar", "bildirimler", "kullanim", "ayarlar"] },
];

export interface Route {
  projectId: string;
  screen: Screen;
  id: string | null;
}

export const linkTo = (projectId: string, screen: Screen, id?: string) =>
  `#/${encodeURIComponent(projectId)}/${screen}${id ? `/${encodeURIComponent(id)}` : ""}`;

function decode(part: string | undefined): string | null {
  try {
    return part ? decodeURIComponent(part) : null;
  } catch {
    return null;
  }
}

function read(hash: string): Route {
  const [, project, screen, id] = hash.split("/");
  return { projectId: decode(project) ?? "genel", screen: screen && Object.hasOwn(screens, screen) ? (screen as Screen) : "genel", id: decode(id) };
}

const current = () => location.hash;
const changes = new EventTarget();
function subscribe(update: () => void) {
  addEventListener("hashchange", update);
  changes.addEventListener("navigate", update);
  return () => {
    removeEventListener("hashchange", update);
    changes.removeEventListener("navigate", update);
  };
}

// Seçim listelerinde sonraki tuşu bekletmeden yeni değeri göster.
// Geri ve ileri düğmeleri tarayıcının hashchange olayını kullanır.
export function navigate(hash: string) {
  location.hash = hash;
  changes.dispatchEvent(new Event("navigate"));
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, current);
  return useMemo(() => read(hash), [hash]);
}
