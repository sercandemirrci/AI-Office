import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { blenderTool } from "../../src/server/local/scene.ts";
import { samplePicture } from "../../src/server/mcp/client.ts";
import { presets } from "../../src/server/mcp/presets.ts";
import { until } from "../helpers.js";
import { launch, openPanel } from "./browser.js";

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());
const click = (page, name) => page.getByRole("button", { name, exact: true }).click();

test("Prompt Ajanlar ekranından okunur, değiştirilir ve varsayılana döner", async (context) => {
  const { page, go, workspace, errors } = await openPanel(context, browser);
  await go("ajanlar");
  await click(page, "Promptu gör: SEO Uzmanı");
  const dialog = page.getByRole("dialog", { name: "SEO Uzmanı promptu" });
  await dialog.getByText("Bu rol varsayılan uzmanlık talimatını kullanıyor.").waitFor();
  assert.match(await dialog.getByLabel("Rol ve uzmanlık talimatı").innerText(), /Konuyu arama niyetine göre grupla/);
  await dialog.getByText("Bütün ajanların ortak kuralları").click();
  assert.match(await dialog.getByLabel("Bütün ajanların ortak kuralları").innerText(), /Türkçe yaz/);
  await dialog.getByLabel("Kullanım").selectOption("kontrol");
  await dialog.getByText("Yerel araçlar").waitFor({ state: "detached" });
  await dialog.getByRole("link", { name: /Talimatı düzenlemek için/ }).click();
  await page.getByLabel("Çalışma talimatı").fill("Yalnızca başlık öner.");
  await click(page, "Değişiklikleri kaydet");
  await page.getByText("Bu rolün talimatını özelleştirdin.").waitFor();
  assert.equal(workspace.office.getAgent("seo-uzmani").instruction, "Yalnızca başlık öner.");
  await click(page, "Varsayılana dön");
  await page.getByText("Bu rol varsayılan uzmanlık talimatını kullanıyor.").waitFor();
  assert.equal(workspace.office.getAgent("seo-uzmani").version, 3);
  await go("ajanlar/genel-mudur");
  await page.getByText("Planlama kuralları ve ekip listesi").click();
  assert.match(await page.getByLabel("Planlama kuralları ve ekip listesi").innerText(), /Bağlı araçlar: Görsel üretimi/);
  assert.deepEqual(errors, []);
});

test("Araç ajana panelden verilir, tasarımcının görseli izinle üretilir ve her yerde görünür", async (context) => {
  const { page, go, workspace, errors } = await openPanel(context, browser);
  await go("ajanlar/icerik-ureticisi");
  await click(page, "MCP bağlantılarını yönet");
  const dialog = page.getByRole("dialog", { name: "MCP bağlantıları" });
  await dialog.getByText(/0 TL kuralı nedeniyle kapalı\. Resmî MCP bağlantısı/).waitFor();
  assert.equal(await dialog.getByRole("button", { name: /Higgsfield/ }).count(), 0);
  assert.equal(await dialog.getByRole("button", { name: /Figma/ }).count(), 0);
  await dialog.getByRole("button", { name: "Sına: Blender" }).waitFor();
  await dialog.getByText(/Bağlanınca kullanacak ajanlar: .*İçerik Üreticisi/).first().waitFor();
  await click(page, "Bağla: Canva");
  await dialog.getByRole("button", { name: "Kaldır: Canva" }).waitFor();
  await dialog.getByRole("button", { name: "Kapat", exact: true }).click();
  // Hazır araçlar bağlanınca uygun ajana sorarak kullanılmak üzere verilir.
  assert.equal(await page.getByLabel("create-design").inputValue(), "sor");
  assert.equal(await page.getByLabel("create-design").locator("option").count(), 2);
  await page.getByText("Bu bilgisayarda çalışır, girdi dışarı gitmez.").waitFor();
  await page.getByLabel("web_search").selectOption({ label: "Sormadan kullan" });
  await page.getByLabel("ask_wiki_question").selectOption({ label: "Her seferinde bana sor" });
  await page.getByLabel("flux1_schnell_infer").selectOption({ label: "Kapalı" });
  await click(page, "Araçları kaydet");
  const own = () => workspace.connections.overview().agents["icerik-ureticisi"];
  await until(() => own().some((item) => item.tool === "ask_wiki_question"), "atama");
  assert.equal(own().find((item) => item.tool === "web_search").mode, "otomatik");
  assert.equal(own().some((item) => item.tool === "flux1_schnell_infer"), false);

  const loaded = (image) => image.evaluate(async (element) => { await element.decode(); return element.naturalWidth; });
  const id = workspace.engine.createTask({ request: "Kahve dükkânı için afiş görseli", agentId: "grafik-tasarimci" });
  await until(() => workspace.views.getTask("genel", id).status === "waiting_user", "izin");
  await go(`gorevler/${id}`);
  await page.getByRole("link", { name: "Onaylar ekranında karar ver" }).click();
  await page.getByRole("heading", { name: /Grafik Tasarımcı, Görsel üretimi/ }).waitFor();
  await page.getByText(/A calm sunset/).waitFor();
  await click(page, "İzin ver ve çalıştır");
  await until(() => workspace.views.getTask("genel", id).status === "completed", "teslim");
  await go(`gorevler/${id}`);
  assert.equal(await loaded(page.getByRole("img", { name: /Üretilen görsel/ })), 320);
  await page.getByText(/Grafik Tasarımcı · Görsel üretimi .* · Tamamlandı/).click();
  await page.getByLabel("Dönen sonuç").waitFor();

  // Görseli adıyla kullanan sayfa, yalıtılmış önizlemede de gösterir.
  const [file] = workspace.files.list("genel").filter((item) => item.name.startsWith("gorsel-"));
  workspace.db.prepare("UPDATE steps SET output = ? WHERE task_id = ?").run(`<!doctype html><html><body><h1>Kahve</h1><img src="${file.name}" alt="Afiş"></body></html>`, id);
  await page.reload();
  const inside = page.frameLocator('iframe[title="Arayüz önizlemesi"]').getByRole("img", { name: "Afiş" });
  await until(async () => /^data:image\/png/.test(await inside.getAttribute("src") ?? ""), "gömülü görsel");
  assert.equal(await loaded(inside), 320);

  const chat = workspace.engine.createTask({ request: "Bana bir görsel yap", agentId: "ui-ux-designer", kind: "chat" });
  const pending = await until(() => workspace.approvals.list().find((item) => item.status === "pending"), "görüşme izni");
  await workspace.approvals.approve(pending.id, pending.digest);
  await until(() => workspace.views.getTask("genel", chat).status === "completed", "yanıt");
  await go("gorusme/ui-ux-designer");
  assert.equal(await loaded(page.locator(".chat img[alt^='Üretilen']")), 320);
  await go("arsiv");
  await page.getByRole("button", { name: `Aç: ${file.name}, sürüm 1` }).click();
  assert.equal(await loaded(page.getByRole("dialog").getByRole("img")), 320);
  assert.deepEqual(errors, []);
});

test("3D sahne Blender aracıyla üretilir, dosyalar görevden ve arşivden indirilir", async (context) => {
  const files = [["PNG", samplePicture(32, 32), "png"], ["GLB", Buffer.from("glTF\u0002\u0000\u0000\u0000", "latin1"), "glb"], ["BLEND", Buffer.from("BLENDER-v405\u0000"), "blend"]];
  const blender = {
    list: async () => [blenderTool],
    call: async () => ({ ok: true, text: "Masa: 5 parça.", images: files.map(([, data, extension]) => ({ data, extension })) }),
  };
  const { page, go, workspace, errors } = await openPanel(context, browser, { blender });
  const id = workspace.engine.createTask({ request: "Ahşap masa için 3D model", agentId: "grafik-tasarimci" });
  // Yerel araç sormadan çalışır.
  await until(() => workspace.views.getTask("genel", id).status === "completed", "teslim");
  await go(`gorevler/${id}`);
  await page.getByRole("link", { name: /model-\w{8}\.glb dosyasını indir/ }).waitFor();
  await page.getByRole("link", { name: /sahne-\w{8}\.blend dosyasını indir/ }).waitFor();
  assert.equal(await page.getByRole("img", { name: /Üretilen görsel/ }).count(), 1);
  await go("arsiv");
  await page.getByRole("button", { name: /Aç: model-/ }).click();
  await page.getByRole("dialog").getByText(/GLB görüntüleyiciyle açılır/).waitFor();
  assert.deepEqual(errors, []);
});

test("Hesap ve anahtar isteyen hizmetler panelden bağlanır, giriş kendi sekmesinde açılır", async (context) => {
  const pending = { address: "https://www.canva.com/api/oauth/authorize?x=1", state: "tek-kullanimlik-durum" };
  const oauth = { start: async () => pending, finish: async () => ({ access: "a", refresh: "r", expiresAt: null }), renew: async (grant) => grant, revoke: async () => {} };
  const mcp = { list: async (endpoint) => presets.find((item) => item.url === endpoint.url)?.tools ?? [], call: async () => ({ ok: true, text: "", images: [] }) };
  const secrets = { protect: async (text) => Buffer.from(text).toString("base64"), reveal: async (value) => Buffer.from(value, "base64").toString() };
  const { page, go, url, errors, browserContext } = await openPanel(context, browser, { mode: "gercek", oauth, mcp, secrets });
  await go("ajanlar");
  await click(page, "MCP bağlantıları");
  const dialog = page.getByRole("dialog", { name: "MCP bağlantıları" });
  await click(page, "Hesabımla bağla: Canva");
  const link = dialog.getByRole("link", { name: "www.canva.com giriş sayfasını aç" });
  await link.waitFor();
  assert.deepEqual([await link.getAttribute("href"), await link.getAttribute("target"), await link.getAttribute("rel")], [pending.address, "_blank", "noopener noreferrer"]);
  const back = await browserContext.newPage();
  await back.goto(`${url}/baglanti/donus?code=kod&state=${pending.state}`);
  await back.getByRole("heading", { name: "Bağlantı kuruldu" }).waitFor();
  await back.close();
  await dialog.getByRole("button", { name: "Kaldır: Canva" }).waitFor();
  await link.waitFor({ state: "detached" });
  await dialog.getByText(/hesabınla bağlı/).waitFor();
  await click(page, "Anahtar gir: GitHub (salt okunur)");
  await dialog.getByLabel("Erişim anahtarı").fill("ornek-anahtar");
  await click(page, "Anahtarla bağla");
  await dialog.getByRole("button", { name: "Kaldır: GitHub (salt okunur)" }).waitFor();
  await click(page, "Kendi sunucunu ekle");
  await dialog.getByLabel("Giriş türü").selectOption("anahtar");
  await dialog.getByLabel("Erişim anahtarı").waitFor();
  await dialog.getByLabel("Giriş türü").selectOption("oturum");
  await dialog.getByRole("button", { name: "Giriş sayfasını hazırla" }).waitFor();
  assert.deepEqual(errors, []);
});
