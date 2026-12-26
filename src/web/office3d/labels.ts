// Karakter etiketlerinin ekrandaki yerleşimi. Üst üste binen etiketlerden önemsiz olanı küçülür.

export interface Tag {
  id: string;
  x: number;
  y: number;
  width: number;
  // Küçük sayı önce yerleşir: seçili, dikkat isteyen, çalışan, boşta.
  rank: number;
}
export interface Placement {
  full: boolean;
  lift: number;
}

export const tagHeight = 34;
export const pipSize = 16;
const gap = 3;
const raised = Array.from({ length: 8 }, (_, i) => i * 22);

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
const overlaps = (a: Box, b: Box) => a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;
const boxOf = (tag: Tag, width: number, height: number, lift: number): Box => ({
  left: tag.x - width / 2, right: tag.x + width / 2, bottom: tag.y - lift, top: tag.y - lift - height,
});

export function arrange(tags: Tag[]): Map<string, Placement> {
  const result = new Map<string, Placement>();
  const sorted = [...tags].sort((a, b) => a.rank - b.rank || b.y - a.y || a.id.localeCompare(b.id));
  // Herkesin en azından küçük işareti görünür. Tam etiketler bu işaretlerin üstünü kapatmaz.
  const pips = new Map(sorted.map((tag) => [tag.id, boxOf(tag, pipSize, pipSize, 0)]));
  const placed: Box[] = [];
  for (const tag of sorted) {
    const free = (level: number, spare: boolean) => {
      const box = boxOf(tag, tag.width, tagHeight, level);
      return !placed.some((other) => overlaps(box, other)) && (!spare || ![...pips].some(([id, pip]) => id !== tag.id && !result.has(id) && overlaps(box, pip)));
    };
    // Çalışan ve dikkat isteyen ajanın etiketi gerekirse yukarı kayar, yer yoksa boştakilerin işaretini örter.
    const levels = tag.rank < 3 ? raised : [0];
    const lift = levels.find((level) => free(level, true)) ?? (tag.rank < 3 ? levels.find((level) => free(level, false)) : undefined);
    // Seçili ajanın etiketi her durumda okunur.
    const full = lift !== undefined || tag.rank === 0;
    result.set(tag.id, { full, lift: lift ?? 0 });
    placed.push(full ? boxOf(tag, tag.width, tagHeight, lift ?? 0) : pips.get(tag.id)!);
  }
  return result;
}
