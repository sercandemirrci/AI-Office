const quietMs = 100;

// Panelin güncel veriyi yeniden okuması için sıra numarası yayar. İçerik taşımaz,
// böylece akış kopup yeniden bağlandığında kaçırılmış kayıt oluşmaz.
export function createChanges() {
  const listeners = new Set<(revision: number) => void>();
  let revision = 1;
  let timer: NodeJS.Timeout | undefined;

  return {
    revision: () => revision,
    touch() {
      if (timer) return;
      // Kısa bekleme, aynı işlemdeki değişiklikleri birleştirir ve veritabanı kaydının bitmesini sağlar.
      timer = setTimeout(() => {
        timer = undefined;
        revision += 1;
        listeners.forEach((listener) => listener(revision));
      }, quietMs);
      timer.unref();
    },
    subscribe(listener: (revision: number) => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type Changes = ReturnType<typeof createChanges>;
