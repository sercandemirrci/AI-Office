// Ajan yanıtındaki yaygın Markdown işaretlerini ayırır. Çıktı güvenilmez olduğu için HTML üretmez,
// bağlantıları tıklanır yapmaz ve tanımadığı her şeyi düz metin bırakır.
export interface ListItem { marker: string; depth: number; text: string }
export type Block =
  | { type: "heading" | "paragraph" | "code"; text: string }
  | { type: "list"; items: ListItem[] }
  | { type: "table"; head: string[]; rows: string[][] };
export interface Inline { type: "text" | "strong" | "em" | "code"; text: string }

const fence = /^\s*(```|~~~)/;
const heading = /^#{1,6}\s+(\S.*)$/;
const listItem = /^(\s*)([-*•]|\d{1,3}[.)])\s+(\S.*)$/;
const cells = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
const isDivider = (line: string | undefined) => line !== undefined && line.includes("-") && line.includes("|") && /^[\s:|-]+$/.test(line);

export function parseBlocks(source: string): Block[] {
  const lines = source.replaceAll("\r\n", "\n").split("\n");
  const blocks: Block[] = [];
  let open: Block | null = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    const mark = fence.exec(line)?.[1];
    if (mark) {
      const code: string[] = [];
      for (index += 1; index < lines.length && !lines[index]!.trim().startsWith(mark); index += 1) code.push(lines[index]!);
      blocks.push({ type: "code", text: code.join("\n") });
      open = null;
      continue;
    }
    if (!line.trim()) {
      // Maddeler arasındaki boş satır listeyi bölmez.
      if (open?.type !== "list") open = null;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      open = null;
      continue;
    }
    const title = heading.exec(line)?.[1];
    if (title) {
      blocks.push({ type: "heading", text: title });
      open = null;
      continue;
    }
    if (line.trim().startsWith("|") && isDivider(lines[index + 1])) {
      const rows: string[][] = [];
      const head = cells(line);
      for (index += 2; index < lines.length && lines[index]!.trim().startsWith("|"); index += 1) rows.push(cells(lines[index]!));
      index -= 1;
      blocks.push({ type: "table", head, rows });
      open = null;
      continue;
    }
    const item = listItem.exec(line);
    if (item) {
      const next = { marker: /\d/.test(item[2]!) ? item[2]! : "•", depth: Math.min(3, Math.floor(item[1]!.length / 2)), text: item[3]! };
      if (open?.type === "list") open.items.push(next);
      else blocks.push(open = { type: "list", items: [next] });
      continue;
    }
    if (open?.type === "list" && (/^\s/.test(line) || lines[index - 1]!.trim())) {
      open.items.at(-1)!.text += `\n${line.trim()}`;
    } else if (open?.type === "paragraph") {
      open.text += `\n${line}`;
    } else {
      blocks.push(open = { type: "paragraph", text: line });
    }
  }
  return blocks;
}

export function parseInline(text: string): Inline[] {
  const parts: Inline[] = [];
  let end = 0;
  for (const match of text.matchAll(/`([^`\n]+)`|\*\*([^*\n]+)\*\*|(?<![\p{L}\p{N}*])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?![\p{L}\p{N}*])/gu)) {
    if (match.index > end) parts.push({ type: "text", text: text.slice(end, match.index) });
    parts.push(match[1] ? { type: "code", text: match[1] } : match[2] ? { type: "strong", text: match[2] } : { type: "em", text: match[3]! });
    end = match.index + match[0].length;
  }
  if (end < text.length) parts.push({ type: "text", text: text.slice(end) });
  return parts;
}
