import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { until } from "../helpers.js";
import { launch, openPanel } from "./browser.js";

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

const heading = (page, name) => page.getByRole("heading", { level: 1, name, exact: true }).waitFor();

test("Zamanlanan iş panelden kurulur, zamanı gelince çalışır, sonucu bildirilir", async (context) => {
  const { page, workspace, go, errors } = await openPanel(context, browser);
  // Windows bildirimi yerine gösterilen içerik kaydedilir.
  await page.evaluate(() => {
    window.popups = [];
    window.Notification = class {
      static permission = "default";
      static async requestPermission() { return (this.permission = "granted"); }
      constructor(title, options) { window.popups.push({ title, body: options.body }); }
      close() {}
    };
    document.hasFocus = () => false;
  });
  await page.getByRole("link", { name: "Bildirimler" }).click();
  await page.getByText("Henüz bildirim yok.").waitFor();
  await page.getByRole("checkbox", { name: "Panel önde değilken Windows bildirimi göster" }).check();

  await page.getByRole("link", { name: "Zamanlama" }).click();
  await page.getByRole("button", { name: "Yeni zamanlama" }).click();
  const form = page.getByRole("dialog", { name: "Yeni zamanlama" });
  await form.getByLabel("Ne yapılmasını istiyorsun?").fill("Haftalık satış özeti");
  await form.getByLabel("Kime verilsin?").selectOption({ label: "Satış Uzmanı" });
  await form.getByLabel("Ne sıklıkla?").selectOption({ label: "Seçtiğim günler" });
  await form.getByLabel("Pazartesi").uncheck();
  await form.getByLabel("Cuma", { exact: true }).check();
  await form.getByLabel("Saat", { exact: true }).fill("17:30");
  await form.getByRole("button", { name: "Kaydet" }).click();
  await page.getByText("Cuma 17:30 · Satış Uzmanı").waitFor();
  const [saved] = workspace.scheduler.list("genel");
  assert.deepEqual(saved.rule, { type: "weekly", days: [5], time: "17:30" });

  // Uyanış iki hafta sonradır: ilk çalışma kaçar, ikincisi telafi edilir.
  workspace.scheduler.tick(saved.nextAt + 8 * 24 * 60 * 60_000);
  await page.getByText("Son çalışmalar").click();
  await page.getByText("Kaçırıldı").waitFor();
  await page.getByText("Geç sıraya alındı").waitFor();
  await page.getByRole("link", { name: "2 okunmamış bildirim" }).waitFor();
  await until(() => page.evaluate(() => window.popups.length >= 2));
  const popups = await page.evaluate(() => window.popups);
  assert.deepEqual(popups.map((item) => item.title).sort(), ["Görev teslim edildi", "Zamanlanmış iş"]);
  assert.equal(JSON.stringify(popups).includes("satış"), false);

  await page.getByRole("link", { name: "Bildirimler" }).click();
  await page.getByText(/2 çalışma kaçırıldı\. Sonuncusu sıraya alındı/).waitFor();
  await page.getByRole("listitem").filter({ hasText: "Görev teslim edildi" }).getByRole("link").click();
  await heading(page, "Haftalık satış özeti");
  await page.getByRole("link", { name: "1 okunmamış bildirim" }).waitFor();
  await go("bildirimler");
  await page.getByRole("button", { name: "Tümünü okundu say" }).click();
  await until(async () => (await page.getByText("okunmamış").count()) === 0 && (await page.locator(".new").count()) === 0);

  await go("zamanlama");
  await page.getByRole("button", { name: "Düzenle: Haftalık satış özeti" }).click();
  await page.getByRole("dialog").getByLabel("Ne sıklıkla?").selectOption({ label: "Her ay" });
  await page.getByRole("dialog").getByLabel("Ayın günü").fill("31");
  await page.getByRole("dialog").getByRole("button", { name: "Kaydet" }).click();
  await page.getByText("Her ayın 31. günü 17:30").waitFor();
  await page.getByRole("button", { name: "Duraklat: Haftalık satış özeti" }).click();
  await page.getByText("Duraklatıldı").first().waitFor();
  assert.deepEqual(errors, []);
});

test("Görev sonucu yalnızca onaylanan metinle ve bir kez dışarı gider", async (context) => {
  const received = [];
  let answer = true;
  const target = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => { body += chunk; }).on("end", () => {
      received.push(JSON.parse(body).text);
      if (answer) response.end();
    });
  });
  await new Promise((resolve) => target.listen(0, "127.0.0.1", resolve));
  context.after(() => { target.closeAllConnections(); target.close(); });

  const { page, workspace, go, errors } = await openPanel(context, browser, { sendTimeoutMs: 300 });
  await go("ayarlar");
  await page.getByRole("button", { name: "Bağlantı ekle" }).click();
  const form = page.getByRole("dialog", { name: "Yeni dış bağlantı" });
  assert.deepEqual(await form.getByLabel("Tür").locator("option").allTextContents(), ["Bu bilgisayardaki program"]);
  await form.getByLabel("Bağlantı adı").fill("Deneme");
  await form.getByLabel("Adres").fill("https://api.ornek.com/ucretli");
  await form.getByRole("button", { name: "Kaydet" }).click();
  await form.getByText("Yerel adres http://127.0.0.1 ile başlamalı.").waitFor();
  await form.getByLabel("Adres").fill(`http://127.0.0.1:${target.address().port}/`);
  await form.getByRole("button", { name: "Kaydet" }).click();
  await page.getByText("Bu bilgisayardaki program · 127.0.0.1").waitFor();

  const id = workspace.engine.createTask({ request: "Duyuru metni", agentId: "icerik-ureticisi" });
  const ask = async (text) => {
    await go(`gorevler/${id}`);
    await page.getByRole("button", { name: "Sonucu gönder…" }).click();
    const field = page.getByLabel("Gönderilecek metin");
    assert.match(await field.inputValue(), /^Duyuru metni\n\nDemo raporu/);
    await field.fill(text);
    await page.getByRole("button", { name: "Onay isteği aç" }).click();
    await heading(page, "Onaylar");
    await page.getByRole("article").getByText(text).waitFor();
  };
  await ask("Yarın açılıyoruz");
  assert.deepEqual(received, []);
  await page.getByRole("button", { name: "Onayla ve gönder" }).dblclick();
  await page.getByText("Uygulandı. Hedef iletiyi kabul etti.").waitFor();
  assert.deepEqual(received, ["Yarın açılıyoruz"]);

  answer = false;
  await ask("İkinci duyuru");
  await page.getByText("daha önce gönderildi").waitFor();
  await page.getByRole("button", { name: "Onayla ve gönder" }).click();
  await page.getByRole("alert").getByText("Metin ulaşmış olabilir.").waitFor();
  await go(`gorevler/${id}`);
  await page.getByText("Sonucu belirsiz").waitFor();
  await page.getByRole("button", { name: "Ulaştı", exact: true }).click();
  await page.getByText("Ulaştığını sen işaretledin.").waitFor();
  assert.equal(received.length, 2);
  assert.deepEqual(errors, []);
});

test("Gerçek modda zamanı gelen iş kullanıcı başlatmadan ve teyit vermeden çalışmaz", async (context) => {
  const runs = [];
  const adapter = (name) => ({
    name, model: "sahte",
    connect: async (provider) => ({ provider, adapter: name, state: "blocked", reasons: ["Teyit yok."], version: "1", plan: "pro", account: "ozet", quota: null, checkedAt: "", capabilities: {} }),
    run: async (request) => { runs.push(request); },
  });
  const { page, workspace, go } = await openPanel(context, browser, { mode: "gercek", adapters: { claude: adapter("claude"), codex: adapter("codex") } });
  const { nextAt } = workspace.scheduler.create("genel", {
    request: "Gerçek özet", agentId: "is-analisti", priority: 2, review: false, scenario: null, zone: "Europe/Istanbul", catchUp: true,
    rule: { type: "weekly", days: [1, 2, 3, 4, 5, 6, 7], time: "09:00" },
  });
  workspace.scheduler.tick(nextAt);
  await go("bildirimler");
  await page.getByText("Görev başlatılmayı bekliyor", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Gerçek özet" }).click();
  await page.getByRole("button", { name: "Görevi başlat" }).click();
  await page.getByRole("link", { name: "Hesabı teyit et" }).waitFor();
  assert.equal(runs.length, 0);
});
