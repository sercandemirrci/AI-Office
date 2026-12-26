import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { recommendationOf } from "../../src/server/office/recommend.ts";
import { createSessions } from "../../src/server/session.ts";
import { until } from "../helpers.js";
import { launch, openPanel } from "./browser.js";

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

// Fare kullanmadan, Tab ile istenen öğeye ulaşır. Ulaşılamayan öğe testi düşürür.
async function tabTo(page, role, name) {
  // Açık iletişim kutusu varken arkadaki öğeler kullanılamaz.
  const dialog = page.getByRole("dialog");
  const target = ((await dialog.count()) ? dialog : page).getByRole(role, { name, exact: true });
  await target.waitFor();
  for (let step = 0; step < 120; step += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return target;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Klavyeyle ulaşılamadı: ${name}`);
}

async function press(page, role, name) {
  await tabTo(page, role, name);
  await page.keyboard.press("Enter");
}

// Seçim listesinde ok tuşlarıyla istenen değere gelir.
async function choose(page, name, option) {
  const list = await tabTo(page, "combobox", name);
  await page.keyboard.press("Home");
  for (let step = 0; step < 40; step += 1) {
    if (await list.evaluate((element) => element.selectedOptions[0]?.text) === option) return;
    await page.keyboard.press("ArrowDown");
  }
  throw new Error(`Listede bulunamadı: ${option}`);
}

const heading = (page, name) => page.getByRole("heading", { level: 1, name, exact: true }).waitFor().catch(async (error) => {
  throw new Error(`${name} başlığı açılmadı. Ekrandaki metin: ${(await page.locator("body").innerText()).slice(0, 1_500)}`, { cause: error });
});
const open = async (page, name) => {
  await press(page, "link", name);
  await heading(page, name);
};

test("Ajan penceresi gizlenir, geri açılır ve dışarı tıklayınca kapanır. Hızlı görüşme seçimi ve geçmişi paylaşır", async (context) => {
  const { page, go, errors } = await openPanel(context, browser);
  await page.evaluate(() => localStorage.setItem("ai-office-ofis", "2d"));
  await go("ofis");
  const panel = page.getByRole("complementary", { name: "Seçilen ajan" });
  const desk = page.getByRole("button", { name: "QA Engineer Boşta" });
  await desk.click();
  await panel.getByRole("button", { name: "Ajanı gizle" }).click();
  await panel.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "QA Engineer penceresini göster" }).click();
  await panel.getByRole("heading", { name: "QA Engineer" }).waitFor();
  await panel.getByRole("button", { name: "Ajan penceresini kapat" }).click();
  await panel.waitFor({ state: "hidden" });
  await desk.click();
  await panel.waitFor();
  await page.locator("main h1").click();
  await panel.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Hızlı görüşmeyi aç" }).click();
  const chat = page.getByRole("region", { name: "Hızlı görüşme" });
  assert.equal(await chat.getByRole("combobox").inputValue(), "qa-engineer");
  const message = chat.getByRole("textbox");
  await message.fill("Deneme iletisi");
  await message.press("Shift+Enter");
  assert.equal(await message.inputValue(), "Deneme iletisi\n");
  await message.press("Enter");
  await chat.getByText("Demo raporu. QA Engineer").waitFor();
  const background = (locator) => locator.evaluate(element => getComputedStyle(element).backgroundColor);
  const delivered = await background(chat.locator(".status").first());
  assert.equal(delivered, await background(page.locator(".desk[data-status=completed] .status")));
  assert.notEqual(delivered, await background(page.locator(".desk[data-status=idle] .status").first()));
  await chat.getByRole("link", { name: "Görüşmeyi genişlet" }).click();
  await page.getByRole("list", { name: "QA Engineer ile görüşme" }).getByText("Deneme iletisi", { exact: true }).waitFor();
  assert.deepEqual(errors, []);
});

test("Kenar çubuğu masaüstü tercihini hatırlar ve telefonda çekmece olarak açılır", async (context) => {
  const { page } = await openPanel(context, browser);
  const nav = page.getByRole("navigation");
  await page.locator("#sidebar").getByRole("button", { name: "Kenar çubuğunu gizle" }).click();
  await page.reload();
  const toggle = page.getByRole("button", { name: "Kenar çubuğunu göster" });
  await toggle.waitFor();
  assert.equal(await nav.count(), 0);
  await toggle.click();
  await nav.waitFor();
  await page.setViewportSize({ width: 360, height: 800 });
  await toggle.click();
  await nav.getByRole("link", { name: "Ajanlar" }).click();
  await heading(page, "Ajanlar");
  await nav.waitFor({ state: "hidden" });
  await page.getByRole("link", { name: "İş Analisti" }).click();
  await heading(page, "İş Analisti");
  await page.getByRole("button", { name: "Hızlı görüşmeyi aç" }).click();
  await page.getByRole("textbox", { name: "İş Analisti için ileti" }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test("Görev, Kanban, proje geçişi, görüşme, onay, arşiv ve acil durdurma yalnızca klavyeyle yapılır", async (context) => {
  const { page, workspace, errors } = await openPanel(context, browser);

  // Yeni görev, doğrudan bir ajana.
  await press(page, "button", "Yeni görev");
  await page.getByRole("dialog", { name: "Yeni görev" }).waitFor();
  await page.keyboard.type("Açılış duyurusunu yaz");
  // Genel Müdür listede bir kez, işi dağıtan seçenek olarak bulunur.
  const choices = await page.getByRole("combobox", { name: "Kime verilsin?" }).locator("option").allTextContents();
  assert.deepEqual(choices.filter((text) => text.startsWith("Genel Müdür")), ["Genel Müdür planlasın ve dağıtsın"]);
  assert.equal(choices.length, 20);
  await choose(page, "Kime verilsin?", "İçerik Üreticisi");
  await press(page, "button", "Görevi ver");
  await heading(page, "Açılış duyurusunu yaz");
  await page.getByText("Demo raporu. İçerik Üreticisi").first().waitFor();

  // Escape iletişim kutusunu kapatır ve odağı açan düğmeye döndürür.
  await press(page, "button", "Yeni görev");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Yeni görev");

  // Kanban kartından ayrıntıya.
  await open(page, "Görevler");
  await page.getByRole("region", { name: "Tamamlandı, 1 görev" }).waitFor();
  await tabTo(page, "link", "Açılış duyurusunu yaz İçerik Üreticisi");
  await page.keyboard.press("Enter");
  await heading(page, "Açılış duyurusunu yaz");
  // Ekran değişince odak yeni başlıktadır.
  assert.equal(await page.evaluate(() => document.activeElement.tagName), "H1");

  // Yeni proje açma ve projeler arası geçiş.
  await open(page, "Projeler");
  await press(page, "button", "Yeni proje");
  await page.keyboard.type("Mağaza");
  await press(page, "button", "Kaydet");
  await heading(page, "Genel bakış");
  await until(async () => (await page.getByRole("combobox", { name: "Proje" }).evaluate((element) => element.selectedOptions[0].text)) === "Mağaza");
  await open(page, "Görevler");
  await page.getByRole("region", { name: "Tamamlandı, 0 görev" }).waitFor();
  await choose(page, "Proje", "Genel");
  await page.getByRole("region", { name: "Tamamlandı, 1 görev" }).waitFor();

  // Ajan görüşmesi.
  await open(page, "Görüşme");
  await choose(page, "Görüşülecek ajan", "Satış Uzmanı");
  await tabTo(page, "textbox", "Satış Uzmanı için ileti");
  await page.keyboard.type("Teklifi nasıl açalım?");
  await press(page, "button", "Gönder");
  await page.getByRole("list", { name: "Satış Uzmanı ile görüşme" }).getByText("Demo raporu. Satış Uzmanı").waitFor();

  // Yetki isteği açma, reddetme ve onaylama.
  const askPermission = async () => {
    await open(page, "Ajanlar");
    await press(page, "link", "İş Analisti");
    await heading(page, "İş Analisti");
    await tabTo(page, "checkbox", "Test çalıştırma (onay gerekir)");
    await page.keyboard.press("Space");
    await press(page, "button", "Onay isteği aç");
    await press(page, "link", "Onaylar ekranında karar ver");
    await heading(page, "Onaylar");
  };
  const allowed = () => workspace.office.getAgent("is-analisti").permissions.includes("test");
  await askPermission();
  await press(page, "button", "Reddet");
  await page.getByText("Reddedildi. Kullanıcı reddetti.").waitFor();
  assert.equal(allowed(), false);
  await askPermission();
  await press(page, "button", "Onayla");
  await page.getByText("Uygulandı. Ajanın 2. sürümü oluşturuldu.").waitFor();
  assert.equal(allowed(), true);

  // Arşivde rapor açma ve arşivleme.
  await open(page, "Arşiv");
  const report = workspace.files.list("genel").find((file) => file.kind === "rapor");
  await press(page, "button", `Aç: ${report.name}, sürüm 1`);
  await press(page, "button", "İçeriği göster");
  await page.getByLabel("Dosya içeriği").getByText("# Teslim raporu").waitFor();
  await page.keyboard.press("Escape");
  await press(page, "button", `Arşivle: ${report.name}, sürüm 1`);
  await page.getByText("Dosya yok.").waitFor();

  // Acil durdurma ve yeniden açma.
  const slow = workspace.engine.createTask({ request: "Uzun iş", agentId: "satis-uzmani", scenario: "yavas" });
  await until(() => workspace.views.getTask("genel", slow).status === "running");
  await press(page, "button", "Tüm işlemleri durdur");
  await page.getByText("Tüm işlemler durduruldu.").first().waitFor();
  await page.getByText("Çalışan süreç kalmadı.").waitFor();
  assert.equal(workspace.views.getTask("genel", slow).status, "interrupted");
  await press(page, "button", "Kuyruğu yeniden aç");
  await page.getByRole("button", { name: "Tüm işlemleri durdur" }).waitFor();
  assert.deepEqual(errors, []);
});

test("Panelden proje teslimi indirilir, görev ve proje silme ayrı onaylanır", async context => {
  const { page, go, workspace } = await openPanel(context, browser);
  const project = workspace.projects.create({ name: "Teslim denemesi" });
  const id = workspace.engine.createTask({ projectId: project.id, request: "Test teslimi", agentId: "is-analisti" });
  await until(() => workspace.views.getTask(project.id, id).status === "completed");
  await go("gorevler/" + id, project.id);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Proje teslimini indir (ZIP)" }).click();
  assert.equal(await (await download).failure(), null);
  await page.getByRole("button", { name: "Görevi sil…" }).click();
  await page.getByRole("button", { name: "Onayla ve kalıcı sil" }).click();
  await page.getByText(/Uygulandı\. Görev silindi\./).waitFor();
  await go("projeler");
  await page.getByRole("button", { name: "Arşivle: Teslim denemesi" }).click();
  await page.getByRole("button", { name: "Projeyi sil…" }).click();
  await page.getByRole("button", { name: "Onayla ve kalıcı sil" }).click();
  await page.getByText(/Uygulandı\. Proje silindi\./).waitFor();
  assert.throws(() => workspace.projects.get(project.id));
});

test("Akış kopup yeniden bağlanınca kaçırılan durum kendiliğinden görünür", async (context) => {
  const { page, workspace, go, stop, listen } = await openPanel(context, browser);
  await go("gorevler");
  await page.getByRole("region", { name: "Tamamlandı, 0 görev" }).waitFor();
  await stop();
  await page.getByText("Bağlantı koptu.").waitFor();
  const id = workspace.engine.createTask({ request: "Kopukken biten iş", agentId: "is-analisti" });
  await until(() => workspace.views.getTask("genel", id).status === "completed");
  await listen();
  await page.getByRole("region", { name: "Tamamlandı, 1 görev" }).getByText("Kopukken biten iş").waitFor();
  await page.getByText("Bağlantı koptu.").waitFor({ state: "detached" });

  // Uygulama yeniden başlarsa eski oturum açık görünmez.
  await stop();
  await listen(createSessions("demo"));
  await heading(page, "Oturum açık değil");
});

test("Eski sekmeden aynı onay ikinci kez kullanılamaz", async (context) => {
  const { page, browserContext, workspace, url, go } = await openPanel(context, browser);
  workspace.approvals.request("yetki_genislet", { agentId: "is-analisti", expectedVersion: 1, permissions: ["oku", "taslak", "test"] });
  const stale = await browserContext.newPage();
  await stale.route("**/api/events", (route) => route.abort());
  await stale.goto(`${url}/#/genel/onaylar`);
  await stale.getByRole("button", { name: "Onayla" }).waitFor();
  await go("onaylar");
  await page.getByRole("button", { name: "Onayla" }).click();
  await page.getByText("Uygulandı.").first().waitFor();
  await stale.getByRole("button", { name: "Onayla" }).click();
  await stale.getByText("Bu onay isteği daha önce sonuçlandı.").waitFor();
  assert.equal(workspace.office.getAgent("is-analisti").version, 2);
});

test("Görev metnindeki HTML çalışmaz, soru yanıtlanır ve ofis durumu güncellenir", async (context) => {
  const { page, workspace, go } = await openPanel(context, browser);
  const id = workspace.engine.createTask({ request: "<img src=x onerror=\"document.title='ele'\"> tanıtım", scenario: "belirsiz" });
  await page.evaluate(() => localStorage.setItem("ai-office-ofis", "2d"));
  await go("ofis");
  await page.getByRole("button", { name: "Genel Müdür Seni bekliyor" }).click();
  await page.getByRole("complementary", { name: "Seçilen ajan" }).getByRole("link", { name: /tanıtım/ }).click();
  await page.getByText("Hedef kitle kim?").first().waitFor();
  assert.equal(await page.locator("main img:not(.avatar img)").count(), 0);
  assert.doesNotMatch(await page.title(), /^ele$/);
  await page.getByLabel("Yanıtın").fill("Küçük işletmeler");
  await page.getByRole("button", { name: "Yanıtla" }).click();
  await until(() => workspace.views.getTask("genel", id).status === "completed");
  await page.getByText("Demo raporu.").first().waitFor();

  // Olmayan proje adresi Genel projesine döner, olmayan görev açıkça bildirilir.
  await go("gorevler/yok");
  await page.getByText("Görev bulunamadı.").waitFor();
  await go("ofis", "yok");
  await heading(page, "Genel bakış");
});

test("Hareket ve saydamlık panelden seçilir, Windows ayarı yalnızca istenince geçerlidir", async (context) => {
  const { page, go, errors } = await openPanel(context, browser);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const state = () => page.evaluate(() => document.documentElement.dataset.hareket);
  const moving = () => page.evaluate(() => document.getAnimations().length > 0);
  await go("ayarlar");
  assert.equal(await state(), "acik");
  const choose = (name) => page.getByRole("group", { name: "Hareket ve saydamlık" }).getByRole("button", { name }).click();
  await choose("Windows ayarı");
  assert.equal(await state(), "kapali");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await until(async () => (await state()) === "acik", "Windows ayarının değişmesi");
  await choose("Kapalı");
  await page.reload();
  await heading(page, "Ayarlar");
  assert.deepEqual([await state(), await page.evaluate(() => document.documentElement.dataset.cam)], ["kapali", "kapali"]);
  assert.equal(await moving(), false);
  await choose("Açık");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.cam), "acik");
  await go("genel");
  await until(moving, "giriş animasyonu");
  assert.deepEqual(errors, []);
});

test("Gerçek modda iş, hesap teyidi verilene kadar bekler", async (context) => {
  const runs = [];
  const adapter = (name) => ({
    name, model: "sahte",
    connect: async (provider, confirmation) => ({
      provider, adapter: name, state: confirmation ? "ready" : "blocked", reasons: confirmation ? [] : ["Teyit yok."], version: "1", plan: "pro",
      account: "ozet", quota: null, checkedAt: "", capabilities: {},
    }),
    run: async (request) => {
      runs.push(request);
      return { status: "completed", data: { ozet: "Gerçek yanıt" }, detail: null, usage: null, durationMs: 1, retryable: false, closed: true };
    },
  });
  const { page, workspace, go } = await openPanel(context, browser, { mode: "gercek", adapters: { claude: adapter("claude"), codex: adapter("codex") } });
  const id = workspace.engine.createTask({ request: "Gerçek iş", agentId: "is-analisti" });
  await go(`gorevler/${id}`);
  await page.getByRole("link", { name: "Hesabı teyit et" }).click();
  await page.getByRole("region", { name: "Claude Code" }).getByRole("button", { name: "Hesabı teyit et" }).click();
  await page.getByRole("button", { name: "Hesabı oku" }).click();
  const confirm = page.getByRole("button", { name: "Teyit et ve bekleyen işleri başlat" });
  await confirm.waitFor();
  assert.equal(await confirm.isDisabled(), true);
  assert.equal(runs.length, 0);
  await page.getByRole("checkbox", { name: /Plan doğru/ }).check();
  await confirm.click();
  await until(() => workspace.views.getTask("genel", id).status === "completed");
  await page.getByText(/Teyitli: pro planı/).waitFor();
  assert.equal(runs.length, 1);
});

test("Kullanım ekranı iki sağlayıcının güncel limitlerini kendiliğinden okur, eskimiş yüzdeyi göstermez", async (context) => {
  let reads = 0;
  const hour = 3_600_000;
  const quotas = {
    claude: { source: "Claude Code", state: "open", resetsAt: null, windows: [
      { usedPercent: 46, minutes: 300, resetsAt: Date.now() + hour }, { usedPercent: 6, minutes: 10_080, resetsAt: Date.now() + 50 * hour }] },
    codex: { source: "Codex App Server", state: "open", resetsAt: null, windows: [
      { usedPercent: 1, minutes: 300, resetsAt: Date.now() + hour }, { usedPercent: 40, minutes: 10_080, resetsAt: Date.now() - hour }] },
  };
  const adapter = (name) => ({
    name, model: "sahte", run: () => { throw new Error("model isteği"); },
    connect: async (provider) => {
      reads += 1;
      return { provider, adapter: name, state: "blocked", reasons: ["Teyit yok."], version: "1", plan: "pro", account: "ozet", quota: quotas[provider], checkedAt: "", capabilities: {} };
    },
  });
  const { page, workspace, go, errors } = await openPanel(context, browser, { mode: "gercek", adapters: { claude: adapter("claude"), codex: adapter("codex") } });
  workspace.db.prepare("INSERT INTO quota_observations (provider, source, state, windows, resets_at, observed_at) VALUES ('codex', 'Codex App Server', 'open', ?, NULL, ?)")
    .run(JSON.stringify([{ usedPercent: 88, minutes: 300, resetsAt: Date.now() + hour }]), new Date(Date.now() - 5 * hour).toISOString());
  await go("kullanim");
  const claude = page.getByRole("region", { name: "Claude Code" });
  await claude.getByText("5 saatlik sınır: %46 kullanıldı, %54 kaldı").waitFor();
  await claude.getByText("Haftalık sınır: %6 kullanıldı, %94 kaldı").waitFor();
  const codex = page.getByRole("region", { name: "Codex" });
  await codex.getByText("5 saatlik sınır: %1 kullanıldı, %99 kaldı").waitFor();
  await codex.getByText(/Haftalık sınır: .* saatinde sıfırlandı/).waitFor();
  assert.equal(await codex.getByText(/%88|%40/).count(), 0);
  // Kayıt yenilenince ekran yeniden okuma döngüsüne girmez.
  await page.waitForTimeout(600);
  assert.equal(reads, 2);
  quotas.claude = null;
  workspace.db.prepare("UPDATE quota_observations SET observed_at = ? WHERE provider = 'claude'").run(new Date(Date.now() - hour).toISOString());
  await page.reload();
  await claude.getByText(/Güncel limit okunamadı, son bilinen değer gösteriliyor/).waitFor();
  assert.deepEqual(errors, []);
});

test("Yeni kurulumda ilk adımlar görünür, eksik hizmet için yardım ve tek hizmete geçiş sunulur", async (context) => {
  let signedIn = false;
  const adapter = (name) => ({
    name, model: "sahte", run: () => { throw new Error("model isteği"); },
    connect: async (provider) => ({
      provider, adapter: name, state: "blocked", reasons: ["Teyit yok."], version: "1", plan: "pro", account: "ozet", checkedAt: "", capabilities: {},
      quota: { source: "Deneme", state: "open", resetsAt: null, windows: [{ usedPercent: 5, minutes: 300, resetsAt: null }] },
      ...(provider === "codex" ? { setup: "missing", version: null, plan: null, account: null, quota: null } : signedIn ? {} : { setup: "signed_out", plan: null, account: null, quota: null }),
    }),
  });
  const { page, workspace, go, errors } = await openPanel(context, browser, { mode: "gercek", adapters: { claude: adapter("claude"), codex: adapter("codex") } });
  await page.getByRole("heading", { name: "Kendi hesabınla başla" }).waitFor();
  await page.getByRole("link", { name: "Hesabımı bağla" }).click();
  const claude = page.getByRole("region", { name: "Claude Code" });
  const codex = page.getByRole("region", { name: "Codex" });
  await claude.getByRole("heading", { name: "Hesabına giriş yapılmamış" }).waitFor();
  await codex.getByRole("heading", { name: "Bu bilgisayarda kurulu değil" }).waitFor();
  assert.match(await codex.getByRole("link", { name: /eklentisini/ }).getAttribute("href"), /^https:\/\/marketplace\.visualstudio\.com\//);
  assert.equal(await page.getByRole("button", { name: "Hesabı teyit et" }).count(), 0);
  signedIn = true;
  await claude.getByRole("button", { name: "Durumu yeniden oku" }).click();
  await claude.getByRole("button", { name: "Hesabı teyit et" }).waitFor();
  await claude.getByText("5 saatlik sınır: %5 kullanıldı, %95 kaldı").waitFor();
  await codex.getByRole("button", { name: "Yalnızca Claude Code kullan" }).click();
  await until(() => workspace.office.listAgents().every((agent) => agent.provider === "claude"));
  await go("genel");
  await page.getByRole("heading", { name: "Kendi hesabınla başla" }).waitFor();
  assert.deepEqual(errors, []);
});

test("Görev kartından canlı taslak izlenir, düzenlenir ve silme için onaya gönderilir", async context => {
  const requests = [];
  const adapter = { name: "demo", model: "örnek", async run(request) {
    requests.push(request);
    if (requests.length === 1) {
      request.onDraft('~~~dosya index.html\n<h1>İlk taslak</h1><script>alert(1)</script><img src="/yasak"><a href="/yasak">Link</a>\n~~~\n~~~dosya site.css\nh1{color: red; background-image:url(/yasak)}\n~~~');
      await new Promise(resolve => request.signal.addEventListener("abort", resolve, { once: true }));
    }
    return { status: "completed", data: { ozet: "<main>Yeni sayfa</main>" }, detail: null, usage: null, durationMs: 0, retryable: false, closed: true };
  } };
  const { page, go, workspace, errors } = await openPanel(context, browser, { adapterFor: () => adapter });
  const blocked = [];
  page.on("request", request => { if (request.url().endsWith("/yasak")) blocked.push(request.url()); });
  const id = workspace.engine.createTask({ request: "Sayfa oluştur", agentId: "frontend-developer" });
  await go("gorevler");
  await page.getByLabel("Görev ara").fill("bulunmaz");
  assert.equal(await page.locator(".board-card").count(), 0);
  await page.getByLabel("Görev ara").fill("sayfa");
  await page.getByLabel("Ajana göre süz").selectOption("frontend-developer");
  await page.getByLabel("Duruma göre süz").selectOption("Çalışıyor");
  await page.getByRole("link", { name: "Canlı izle" }).click();
  const frame = page.frameLocator('iframe[title="Arayüz önizlemesi"]');
  await frame.getByText("İlk taslak").waitFor();
  assert.equal(await frame.locator("script, img[src], a[href]").count(), 0);
  assert.equal(await frame.locator("h1").evaluate(el => getComputedStyle(el).color), "rgb(255, 0, 0)");
  await page.getByRole("button", { name: "Kaynağı düzenle" }).click();
  await page.getByLabel("Taslak kaynağı").fill("<main>Düzenlenmiş örnek</main>");
  await frame.getByText("Düzenlenmiş örnek").waitFor();
  await page.getByLabel("Frontend Developer için revizyon").fill("Başlığı büyüt");
  await page.getByRole("button", { name: "Durdur ve revize et" }).click();
  await frame.getByText("Yeni sayfa").waitFor();
  assert.match(requests[1].task, /Düzenlenmiş örnek/);
  assert.deepEqual(blocked, []);
  await page.getByRole("link", { name: "Bütün görevler" }).click();
  await page.getByRole("button", { name: /Görevi sil: Sayfa/ }).click();
  await page.waitForURL("**/onaylar");
  assert.equal(workspace.views.getTask("genel", id).status, "completed");
  assert.deepEqual(errors, []);
});

test("Kartlar sağlayıcı önerisini gösterir, toplu geçiş menüsü önerileni uygular", async context => {
  const { page, go, workspace, errors } = await openPanel(context, browser);
  await go("ajanlar");
  for (const [provider, name] of [["codex", "Codex"], ["claude", "Claude Code"]]) {
    await page.getByRole("button", { name: "Tümünü geçir" }).click();
    await page.getByRole("menuitem", { name: new RegExp("^" + name) }).click();
    await page.getByText(new RegExp(name + " sağlayıcısına geçti")).waitFor();
    assert.ok(workspace.office.listAgents().every(agent => agent.provider === provider));
  }
  const card = name => page.locator(".person").filter({ has: page.getByRole("link", { name, exact: true }) }).locator(".advice");
  await card("İçerik Üreticisi").filter({ hasText: "Önerilen: Claude Code · seçili" }).waitFor();
  assert.match(await card("Frontend Developer").innerText(), /Önerilen: Codex · fark az/);
  assert.doesNotMatch(await card("Frontend Developer").innerText(), /seçili/);
  // Klavyeyle açılır, ok tuşu seçim yapmaz, Escape odağı düğmeye verir.
  const opener = page.getByRole("button", { name: "Tümünü geçir" });
  await opener.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("End");
  assert.match(await page.locator(":focus").innerText(), /Claude Code[\s\S]*Değişecek ajan yok/);
  await page.keyboard.press("Escape");
  assert.equal(await opener.evaluate(element => element === document.activeElement), true);
  assert.equal(await page.getByRole("menu").count(), 0);
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: /^Önerilen/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByText(/ajan önerilen sağlayıcısına geçti/).waitFor();
  assert.ok(workspace.office.listAgents().every(agent => agent.provider === recommendationOf(agent).provider));
  assert.deepEqual(errors, []);
});
