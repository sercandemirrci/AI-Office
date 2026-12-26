const deviceName = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

// Proje köküne göreli yazma kapsamını tek biçime çevirir. Geçersiz yol null döner, boş metin projenin tamamıdır.
export function normalizeScope(input: string): string | null {
  const path = input.trim().replaceAll("\\", "/");
  if (!path || path.startsWith("/") || /[:*?"<>|\u0000-\u001f]/.test(path)) return null;
  const parts = path.split("/").filter((part) => part && part !== ".");
  // 8.3 kısa adları ve sondaki nokta/boşluk aynı dosyayı farklı adla gösterebilir.
  if (parts.some((part) => part === ".." || /[. ]$/.test(part) || /~\d/.test(part) || deviceName.test(part))) return null;
  return parts.join("/").normalize("NFC").toLowerCase();
}

export function scopesOverlap(a: string, b: string): boolean {
  return a === "" || b === "" || a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}
