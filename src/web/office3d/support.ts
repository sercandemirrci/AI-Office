import { useEffect, useState } from "react";

// Tarayıcının 3D desteği bir kez ölçülür. "yavas": WebGL var ama ekran kartı hızlandırması yok.
export type Support = "var" | "yavas" | "yok";
let support: Support | undefined;

function probe(strict: boolean): boolean {
  try {
    const context = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: strict });
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}
export const webglSupport = (): Support => (support ??= probe(true) ? "var" : probe(false) ? "yavas" : "yok");

export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}

// Seçim bu tarayıcıda hatırlanır. Kayıt yapılamıyorsa seçim sayfa açık kaldığı sürece geçerlidir.
export function useChoice<T extends string>(key: string, values: readonly T[], initial: () => T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const saved = localStorage.getItem(key) as T | null;
    return saved && values.includes(saved) ? saved : initial();
  });
  return [value, (next) => {
    setValue(next);
    localStorage.setItem(key, next);
  }];
}
