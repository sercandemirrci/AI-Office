import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";
import { until } from "../helpers.js";
import { launch, openPanel } from "./browser.js";

const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const screens = ["genel", "ofis", "gorevler", "zamanlama", "toplantilar", "araclar", "ceo", "surumler", "arastirma", "gorusme/is-analisti", "ajanlar", "ajanlar/grafik-tasarimci", "projeler", "hafiza", "arsiv", "onaylar", "bildirimler", "kullanim", "ayarlar"];

// Gerçek modellerin yanıt biçimi. HTML ve bağlantı çalışmamalı, yazı olarak görünmelidir.
const answer = "## Özet\n**Fiyat** için `fiyat.js` dosyasını *önce* güncelle.\n\n1. Bir\n   - Alt madde\n\n| Ürün | Tutar |\n|---|---|\n| Un | 40 TL |\n\n```js\nconst toplam = 1;\n```\n<img src=x onerror=alert(1)> [tıkla](https://example.com)";

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

// Bütün ekranların bulguları birlikte raporlanır.
async function check(page, label, problems) {
  await page.evaluate(axe);
  const found = await page.evaluate(async () => {
    const { violations } = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] });
    return violations.map((item) => `${item.id}: ${item.nodes.map((node) => node.target.join(" ")+" "+node.failureSummary).slice(0, 3).join(" | ")}`);
  });
  problems.push(...found.map((text) => `${label}: ${text}`));
}

for (const colorScheme of ["light", "dark"]) {
  test(`Her tema okunur, dar ekranda taşmaz ve yeniden açılışta korunur (${colorScheme})`, async (context) => {
    const { page, workspace, go, errors } = await openPanel(context, browser);
    await page.emulateMedia({ colorScheme });
    await page.evaluate(() => localStorage.setItem("ai-office-efekt", "kapali"));
    const { engine, views } = workspace;
    const done = engine.createTask({ request: "Birlikte yürüyen iş", scenario: "coklu" });
    await until(() => views.getTask("genel", done).status === "completed");
    engine.createTask({ request: "Kotada bekleyen iş", agentId: "is-analisti", scenario: "kota" });
    engine.createTask({ request: "Uzun süren iş", agentId: "qa-engineer", scenario: "yavas" });
    const problems = [];
    const grounds = new Set();
    const names = ["Cam ofis", "Gazete", "Terminal", "Afiş", "Plan", "Kil"];
    for (const name of names) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await go("ayarlar");
      await page.getByRole("button", { name: new RegExp(`^${name} `) }).click();
      await page.reload();
      await page.locator(`.theme-card[aria-pressed="true"]`, { hasText: name }).waitFor();
      grounds.add(await page.evaluate(() => getComputedStyle(document.querySelector(".lights")).backgroundColor + getComputedStyle(document.documentElement).fontFamily));
      const dark = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
      assert.equal(dark, colorScheme, name);
      if (name === "Cam ofis") continue; // Aşağıdaki test bütün ekranlarını denetler.
      for (const screen of ["ayarlar", "genel", "gorevler", `gorevler/${done}`, "ajanlar"]) {
        await go(screen);
        await page.locator("main h1").waitFor();
        await page.getByText("Yükleniyor…", { exact: true }).first().waitFor({ state: "detached" });
        await page.setViewportSize({ width: 1280, height: 900 });
        // Plan temasının çubuğu altta sabittir. Sayfa boyunca açılan pencere, yalnızca kaydırma yüzünden örtülen öğeyi kusur saymaz.
        await page.setViewportSize({ width: 1280, height: Math.max(900, await page.evaluate(() => document.documentElement.scrollHeight)) });
        await check(page, `${name}, ${screen}`, problems);
        await page.setViewportSize({ width: 360, height: 800 });
        if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) problems.push(`${name}, ${screen}: dar ekranda taşıyor`);
      }
    }
    assert.equal(grounds.size, names.length);
    assert.deepEqual(problems, []);
    assert.deepEqual(errors, []);
  });

  test(`Bütün ekranlar erişilebilirlik denetiminden geçer ve taşmaz (${colorScheme})`, async (context) => {
    const { page, workspace, go, errors } = await openPanel(context, browser);
    await page.emulateMedia({ colorScheme });
    // Kontrast yalnızca düz zeminde kesin ölçülür. Hareketsiz görünüm denetimi geçiş anına denk gelmekten de korur.
    await page.evaluate(() => localStorage.setItem("ai-office-efekt", "kapali"));
    await page.reload();
    const { engine, views, memory, files, approvals, backups, scheduler, outbound } = workspace;
    const done = engine.createTask({ request: "Birlikte yürüyen iş", scenario: "coklu" });
    await until(() => views.getTask("genel", done).status === "completed");
    workspace.db.prepare("UPDATE steps SET output = ? WHERE task_id = ? AND output IS NOT NULL").run(answer, done);
    engine.createTask({ request: "Kotada bekleyen iş", agentId: "is-analisti", scenario: "kota" });
    engine.createTask({ request: "Uzun süren iş", agentId: "qa-engineer", scenario: "yavas" });
    engine.createTask({ request: "Merhaba", agentId: "is-analisti", kind: "chat" });
    memory.create("genel", { kind: "karar", title: "Renk kararı", content: "Mavi kullanılacak." });
    files.setStatus("genel", files.add({ projectId: "genel", name: "eski.txt", content: "Eski", kind: "belge" }).id, "archived");
    approvals.request("yetki_genislet", { agentId: "is-analisti", expectedVersion: 1, permissions: ["oku", "taslak", "test"] });
    backups.prepareRestore(backups.create().id);
    const work = { agentId: null, priority: 2, review: false, scenario: null, zone: "America/New_York", catchUp: true };
    const { nextAt } = scheduler.create("genel", { ...work, request: "Her sabah özet çıkar", rule: { type: "weekly", days: [1, 2, 3, 4, 5, 6, 7], time: "09:00" } });
    scheduler.create("genel", { ...work, request: "Aylık rapor", rule: { type: "monthly", day: 31, time: "18:00" } });
    scheduler.tick(nextAt + 2 * 24 * 60 * 60_000);
    await outbound.addChannel({ kind: "yerel", name: "Deneme hedefi", address: "http://127.0.0.1:9/" });

    const problems = [];
    for (const screen of [...screens, "ofis 3d", `gorevler/${done}`]) {
      // Ofis iki görünümüyle de denetlenir.
      const scene = screen === "ofis 3d";
      await page.evaluate((view) => localStorage.setItem("ai-office-ofis", view), scene ? "3d" : "2d");
      await go("genel");
      await go(screen.split(" ")[0]);
      if (scene) await page.locator(".tag").first().waitFor({ timeout: 45_000 });
      await page.locator("main h1").waitFor().catch(() => assert.fail(`${screen} açılmadı: ${errors.join(" ")}`));
      await page.getByText("Yükleniyor…", { exact: true }).first().waitFor({ state: "detached" });
      await page.setViewportSize({ width: 1280, height: 900 });
      await check(page, screen, problems);
      await page.setViewportSize({ width: 360, height: 800 });
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) problems.push(`${screen}: dar ekranda taşıyor`);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    const prose = page.locator(".prose").first();
    assert.deepEqual(await prose.evaluate((element) => ["strong", "em", "code", "li", "td", "pre", "img", "a"].map((tag) => element.querySelectorAll(tag).length)), [1, 1, 1, 2, 2, 1, 0, 0]);
    assert.match(await prose.innerText(), /<img src=x onerror=alert\(1\)> \[tıkla\]/);
    await page.getByRole("button", { name: "Yeni görev" }).click();
    await check(page, "yeni görev penceresi", problems);
    await go("ajanlar");
    await page.reload();
    await page.getByRole("button", { name: "Tümünü geçir" }).click();
    await check(page, "toplu geçiş menüsü", problems);
    for (const width of [360, 500, 900]) {
      await page.setViewportSize({ width, height: 800 });
      const inside = () => page.getByRole("menu").evaluate((element) => { const { left, right } = element.getBoundingClientRect(); return left >= 0 && right <= innerWidth; });
      await until(inside, `${width} pikselde menü ekranın içinde`);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.keyboard.press("Escape");
    for (const [button, ready] of [["Promptu gör: Grafik Tasarımcı", "Tam metni kopyala"], ["MCP bağlantıları", "Bağla: Notion"]]) {
      await page.getByRole("button", { name: button }).click();
      await page.getByRole("button", { name: ready }).waitFor();
      await check(page, button, problems);
      await page.setViewportSize({ width: 360, height: 800 });
      if (await page.locator("dialog").evaluate((element) => element.scrollWidth > element.clientWidth + 1)) problems.push(button + ": dar ekranda taşıyor");
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.getByRole("dialog").getByRole("button", { name: "Kapat", exact: true }).click();
    }
    await go("zamanlama");
    await page.reload();
    await page.getByText("Son çalışmalar").click();
    await check(page, "çalışma geçmişi", problems);
    await page.getByRole("button", { name: "Yeni zamanlama" }).click();
    await page.getByLabel("Ne sıklıkla?").selectOption("weekly");
    await check(page, "yeni zamanlama penceresi", problems);
    assert.deepEqual(problems, []);
    assert.deepEqual(errors, []);
  });
}
