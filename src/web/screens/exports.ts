import { strToU8, zipSync } from "fflate";
import type { SourceFile } from "../../server/projects/studio.ts";

export function download(name: string, body: string | Uint8Array) {
  const url = URL.createObjectURL(new Blob([typeof body === "string" ? body : new Uint8Array(body)]));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function archive(files: SourceFile[]) {
  const entries: Record<string, Uint8Array> = Object.create(null);
  for (const f of files) {
    if (!safePath(f.path) || entries[f.path]) throw new Error("Geçersiz veya yinelenen yol.");
    entries[f.path] = strToU8(f.content);
  }
  return zipSync(entries);
}
export const safePath = (name: string) =>
  name.length <= 180 &&
  name
    .split("/")
    .every(
      (n) =>
        /^[\p{L}\p{N}_-][\p{L}\p{N}_. -]{0,119}$/u.test(n) &&
        !/[ .]$/.test(n) &&
        !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(n),
    );
export const escapeText = (v: string) =>
  v
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export function table(text: string) {
  const line = text.split(/\r?\n/, 1)[0];
  const sep = line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",";
  let quoted = false,
    field = "",
    row: string[] = [];
  const rows: string[][] = [];
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (i === text.length || (!quoted && (c === sep || c === "\n"))) {
      if (row.length < 26) row.push(field.replace(/\r$/, ""));
      field = "";
      if (c !== sep) {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (rows.length === 2000) break;
      }
    } else field += c;
  }
  return rows;
}

// Sadece metin ve sayılar yazılır. Kullanıcı girdisi formül veya dış ilişki oluşturamaz.
export function documentFile(text: string, excel: boolean) {
  const root = "http://schemas.openxmlformats.org/";
  const rel = root + "officeDocument/2006/relationships";
  const type = "application/vnd.openxmlformats-officedocument.";
  const main = excel ? "xl/workbook.xml" : "word/document.xml";
  const entries: Record<string, Uint8Array> = {};
  function add(name: string, xml: string) {
    entries[name] = strToU8('<?xml version="1.0" encoding="UTF-8"?>' + xml);
  }
  function relationship(file: string, kind: string, path: string) {
    add(
      file,
      '<Relationships xmlns="' +
        root +
        'package/2006/relationships"><Relationship Id="rId1" Type="' +
        rel +
        "/" +
        kind +
        '" Target="' +
        path +
        '"/></Relationships>',
    );
  }
  add(
    "[Content_Types].xml",
    '<Types xmlns="' +
      root +
      'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/' +
      main +
      '" ContentType="' +
      type +
      (excel ? "spreadsheetml.sheet" : "wordprocessingml.document") +
      '.main+xml"/>' +
      (excel
        ? '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + type + 'spreadsheetml.worksheet+xml"/>'
        : "") +
      "</Types>",
  );
  relationship("_rels/.rels", "officeDocument", main);
  if (excel) {
    const ns = root + "spreadsheetml/2006/main";
    add(
      main,
      '<workbook xmlns="' +
        ns +
        '" xmlns:r="' +
        rel +
        '"><sheets><sheet name="Veri" sheetId="1" r:id="rId1"/></sheets></workbook>',
    );
    relationship("xl/_rels/workbook.xml.rels", "worksheet", "worksheets/sheet1.xml");
    add(
      "xl/worksheets/sheet1.xml",
      '<worksheet xmlns="' +
        ns +
        '"><sheetData>' +
        table(text)
          .map(
            (row) =>
              "<row>" +
              row
                .map((v) =>
                  /^-?(0|[1-9]\d{0,13})(\.\d+)?$/.test(v)
                    ? "<c><v>" + v + "</v></c>"
                    : '<c t="inlineStr"><is><t xml:space="preserve">' + escapeText(v) + "</t></is></c>",
                )
                .join("") +
              "</row>",
          )
          .join("") +
        "</sheetData></worksheet>",
    );
  } else
    add(
      main,
      '<w:document xmlns:w="' +
        root +
        'wordprocessingml/2006/main"><w:body>' +
        text
          .split(/\r?\n/)
          .map((line) => '<w:p><w:r><w:t xml:space="preserve">' + escapeText(line) + "</w:t></w:r></w:p>")
          .join("") +
        "</w:body></w:document>",
    );
  return zipSync(entries);
}

export function slides(text: string) {
  return (
    '<!doctype html><html lang="tr"><meta charset="utf-8"><title>Sunum</title><style>html{scroll-snap-type:y mandatory;background:#102832;color:white;font:clamp(1rem,3vw,3rem) system-ui}body{margin:0}section{box-sizing:border-box;min-height:100vh;display:grid;align-content:center;scroll-snap-align:start;padding:9vw;white-space:pre-wrap;overflow-wrap:anywhere;break-after:page}h1{color:#8ce5cc}@media print{html,h1{color:black;background:white}}</style>' +
    text
      .split(/\r?\n(?:---\r?\n|\s*\n)/)
      .map((part) => {
        const [title, ...lines] = part.split("\n");
        return "<section><h1>" + escapeText(title) + "</h1>" + escapeText(lines.join("\n")) + "</section>";
      })
      .join("") +
    "</html>"
  );
}
