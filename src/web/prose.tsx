import { memo } from "react";
import { parseBlocks, parseInline, type Block } from "./markdown.ts";

function Line({ text }: { text: string }) {
  return parseInline(text).map((part, index) => (
    part.type === "strong" ? <strong key={index}>{part.text}</strong>
      : part.type === "em" ? <em key={index}>{part.text}</em>
        : part.type === "code" ? <code key={index}>{part.text}</code> : part.text
  ));
}

function Section({ block }: { block: Block }) {
  if (block.type === "table") {
    return (
      <div className="prose-table" tabIndex={0} role="group" aria-label="Tablo">
        <table>
          <thead><tr>{block.head.map((cell, column) => <th key={column} scope="col"><Line text={cell} /></th>)}</tr></thead>
          <tbody>{block.rows.map((row, line) => <tr key={line}>{block.head.map((_, column) => <td key={column}><Line text={row[column] ?? ""} /></td>)}</tr>)}</tbody>
        </table>
      </div>
    );
  }
  if (block.type === "list") {
    return <ul>{block.items.map((item, row) => <li key={row} data-depth={item.depth}><span>{item.marker}</span><div><Line text={item.text} /></div></li>)}</ul>;
  }
  if (block.type === "code") return <pre tabIndex={0}>{block.text}</pre>;
  // Başlıklar sayfanın başlık sırasını bozmasın diye kalın satır olarak gösterilir.
  return <p className={block.type === "heading" ? "prose-title" : undefined}><Line text={block.text} /></p>;
}

// Ajanın yanıtı. Çıktı güvenilmez olduğu için yalnızca metin düğümü üretilir.
export const Prose = memo(function Prose({ text }: { text: string }) {
  return <div className="prose">{parseBlocks(text).map((block, index) => <Section key={index} block={block} />)}</div>;
});
