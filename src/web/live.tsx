import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, openSession } from "./api.ts";

// lost: akış koptu, yeniden bağlanılıyor. closed: oturum geçersiz, yeni giriş bağlantısı gerekir.
export type LiveState = "connecting" | "live" | "lost" | "closed";

interface Live {
  state: LiveState;
  tick: number;
  refresh(): void;
  message: string;
  announce(text: string): void;
}

const LiveContext = createContext<Live | null>(null);
// Sunucu 15 saniyede bir nabız gönderir. Bu süre aşılırsa bağlantı ölü sayılır.
const silenceMs = 40_000;
const retryMs = 2_000;

export function LiveProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LiveState>("connecting");
  const [tick, setTick] = useState(0);
  const [message, setMessage] = useState("");
  const refresh = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    let source: EventSource | undefined;
    let retry = 0;
    let silence = 0;
    let stopped = false;

    const listen = () => {
      window.clearTimeout(silence);
      silence = window.setTimeout(() => {
        setState("lost");
        connect();
      }, silenceMs);
    };
    const connect = () => {
      source?.close();
      window.clearTimeout(retry);
      if (stopped) return;
      source = new EventSource("/api/events");
      listen();
      // Sunucu her bağlantıda bir bildirim gönderir. Kopukken kaçan değişiklikler böylece yeniden okunur.
      source.addEventListener("degisiklik", () => {
        listen();
        setState("live");
        refresh();
      });
      source.addEventListener("nabiz", listen);
      source.onerror = () => {
        setState("lost");
        source?.close();
        window.clearTimeout(silence);
        retry = window.setTimeout(async () => {
          try {
            await openSession();
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
              setState("closed");
              return;
            }
          }
          connect();
        }, retryMs);
      };
    };
    connect();
    return () => {
      stopped = true;
      source?.close();
      window.clearTimeout(retry);
      window.clearTimeout(silence);
    };
  }, [refresh]);

  const announce = useCallback((text: string) => {
    // Aynı metin art arda gelirse ekran okuyucu yeniden okusun diye önce boşaltılır.
    setMessage("");
    window.setTimeout(() => setMessage(text), 50);
  }, []);
  const value = useMemo(() => ({ state, tick, refresh, message, announce }), [state, tick, refresh, message, announce]);
  return <LiveContext value={value}>{children}</LiveContext>;
}

export function useLive(): Live {
  const live = useContext(LiveContext);
  if (!live) throw new Error("Canlı bağlantı hazır değil.");
  return live;
}

export interface Loaded<T> {
  data: T | undefined;
  error: string | null;
}

// Her değişiklik bildiriminde yeniden okur. Okuma sırasında eldeki veri ekranda kalır.
export function useData<T>(path: string | null): Loaded<T> {
  const { tick } = useLive();
  const [result, setResult] = useState<{ path: string | null } & Loaded<T>>({ path: null, data: undefined, error: null });

  useEffect(() => {
    if (path === null) return;
    const request = new AbortController();
    api<T>("GET", path, undefined, request.signal).then(
      (data) => setResult({ path, data, error: null }),
      (error: unknown) => {
        if (request.signal.aborted) return;
        const text = error instanceof Error ? error.message : "Veri okunamadı.";
        setResult((old) => ({ path, data: old.path === path && !(error instanceof ApiError && error.status === 404) ? old.data : undefined, error: text }));
      },
    );
    return () => request.abort();
  }, [path, tick]);

  return result.path === path ? result : { data: undefined, error: null };
}

export interface Action {
  busy: boolean;
  error: string | null;
  clear(): void;
  // Başarılıysa sonucu, başarısızsa undefined döndürür. İşlem sürerken ikinci çağrı yok sayılır.
  run<T>(work: () => Promise<T>, done?: string): Promise<T | undefined>;
}

export function useAction(): Action {
  const { refresh, announce } = useLive();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = useRef(false);

  const run = useCallback(async <T,>(work: () => Promise<T>, done?: string) => {
    if (active.current) return undefined;
    active.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await work();
      if (done) announce(done);
      return result;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "İşlem tamamlanamadı.");
      return undefined;
    } finally {
      active.current = false;
      setBusy(false);
      refresh();
    }
  }, [announce, refresh]);

  return { busy, error, clear: useCallback(() => setError(null), []), run };
}
