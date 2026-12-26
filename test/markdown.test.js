import assert from "node:assert/strict";
import test from "node:test";
import { parseBlocks, parseInline } from "../src/web/markdown.ts";

test("Ajan yanıtındaki Markdown bölümlere ayrılır, düz metin olduğu gibi kalır", () => {
  assert.deepEqual(parseBlocks("Merhaba,\n\nSipariş yolda.\nTeşekkürler."), [
    { type: "paragraph", text: "Merhaba," }, { type: "paragraph", text: "Sipariş yolda.\nTeşekkürler." },
  ]);
  assert.deepEqual(parseBlocks("## Plan\r\n1. Bir\n\n2. İki\n   - Alt\n     devamı\n---\nSon"), [
    { type: "heading", text: "Plan" },
    { type: "list", items: [{ marker: "1.", depth: 0, text: "Bir" }, { marker: "2.", depth: 0, text: "İki" }, { marker: "•", depth: 1, text: "Alt\ndevamı" }] },
    { type: "paragraph", text: "Son" },
  ]);
  assert.deepEqual(parseBlocks("```js\nconst a = 1;\n\n# yorum\n```\n| Ad | Tutar |\n|---|---:|\n| Un | 40 |"), [
    { type: "code", text: "const a = 1;\n\n# yorum" },
    { type: "table", head: ["Ad", "Tutar"], rows: [["Un", "40"]] },
  ]);
  // Kapanmayan kod bölümü metni yutmaz.
  assert.deepEqual(parseBlocks("```\nyarım"), [{ type: "code", text: "yarım" }]);
});

test("Satır içi işaretler ayrılır, çarpma, HTML ve bağlantı düz metin kalır", () => {
  assert.deepEqual(parseInline("**Fiyat:** `a*b` ve *ucuz* seçenek"), [
    { type: "strong", text: "Fiyat:" }, { type: "text", text: " " }, { type: "code", text: "a*b" },
    { type: "text", text: " ve " }, { type: "em", text: "ucuz" }, { type: "text", text: " seçenek" },
  ]);
  for (const text of ["3 * 4 * 5 = 60", "2*3*4", "<img src=x onerror=alert(1)>", "[tıkla](https://example.com)", "** açık"]) {
    assert.deepEqual(parseInline(text), [{ type: "text", text }]);
  }
});

test("Uzun ve bozuk yanıt paneli kilitlemez", () => {
  const start = performance.now();
  for (const piece of ["**a ", "*a ", "`", "| - ", "- ", "  "]) parseBlocks(piece.repeat(30_000)).forEach((block) => "text" in block && parseInline(block.text));
  assert.ok(performance.now() - start < 1_500);
});
