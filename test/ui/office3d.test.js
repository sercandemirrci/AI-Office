import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { until } from "../helpers.js";
import { launch, openPanel } from "./browser.js";

// Ekran kartı olmayan makinede sahne yazılımla çizilir. Bu yüzden ilk açılış uzun sürebilir.
const slow = { timeout: 45_000 };

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

const panelOf = (page) => page.getByRole("complementary", { name: "Seçilen ajan" });
const tag = (page, name) => page.locator(".tag", { hasText: name });
const choose = (page, view) => page.getByRole("group", { name: "Görünüm" }).getByRole("button", { name: view, exact: true }).click();

async function openScene(context, options) {
  const opened = await openPanel(context, browser);
  const { page, go } = opened;
  await page.emulateMedia({ reducedMotion: "reduce", ...options });
  // Test, ekran kartı olmasa da 3D görünümü hafif ayarda açar.
  await page.evaluate(() => {
    localStorage.setItem("ai-office-ofis", "3d");
    localStorage.setItem("ai-office-kalite", "dusuk");
    localStorage.setItem("ai-office-efekt", "sistem");
  });
  await page.reload();
  await go("ofis");
  await page.locator(".tag").first().waitFor(slow);
  return opened;
}

const place = async (page, name) => {
  const box = await tag(page, name).boundingBox();
  return [Math.round(box.x), Math.round(box.y)];
};

test("3D ofis 20 rolü gösterir, seçim ve durum ajan paneliyle eşleşir", async (context) => {
  const { page, workspace, errors } = await openScene(context);
  assert.equal(await page.locator(".tag").count(), 20);
  assert.equal(await page.locator(".scene canvas").count(), 1);
  const panel = panelOf(page);
  assert.equal(await panel.count(), 0);
  const area = await page.locator(".scene canvas").boundingBox();

  // Ajan listesi klavyeyle aynı ayrıntıyı açar.
  await page.getByRole("combobox", { name: "Ajan", exact: true }).selectOption("qa-engineer");
  await panel.getByRole("heading", { name: "QA Engineer" }).waitFor();
  assert.deepEqual(await page.locator(".scene canvas").boundingBox(), area);
  assert.equal(await tag(page, "QA Engineer").getAttribute("data-secili"), "true");
  await page.locator(".scene-view canvas").click({ position: { x: 10, y: 10 } });
  await panel.waitFor({ state: "hidden" });

  // Etikete tıklamak da ajanı seçer.
  await tag(page, "SEO Uzmanı").click();
  await panel.getByRole("heading", { name: "SEO Uzmanı" }).waitFor();

  const id = workspace.engine.createTask({ request: "Anahtar kelime", agentId: "seo-uzmani", scenario: "yavas" });
  await tag(page, "SEO Uzmanı").getByText("Çalışıyor").waitFor();
  await panel.locator(".status", { hasText: "Çalışıyor" }).waitFor();
  await panel.getByRole("link", { name: "Anahtar kelime" }).waitFor();
  workspace.engine.cancelTask(id);
  await tag(page, "SEO Uzmanı").getByText("Boşta").waitFor();

  const failed = workspace.engine.createTask({ request: "Hatalı iş", agentId: "seo-uzmani", scenario: "hata" });
  await until(() => workspace.views.getTask("genel", failed).status === "failed");
  await tag(page, "SEO Uzmanı").getByText("Hata aldı").waitFor();
  const done = workspace.engine.createTask({ request: "Kısa iş", agentId: "seo-uzmani", scenario: "basarili" });
  await until(() => workspace.views.getTask("genel", done).status === "completed");
  await tag(page, "SEO Uzmanı").getByText("Teslim etti").waitFor();
  // Panel dışındaki kalite düğmesi pencereyi kapatır, durum korunur.
  await page.getByRole("group", { name: "Görüntü kalitesi" }).getByRole("button", { name: "Yüksek" }).click();
  await panel.waitFor({ state: "hidden" });
  await tag(page, "SEO Uzmanı").getByText("Teslim etti").waitFor();
  await choose(page, "2D");
  await page.getByRole("button", { name: "SEO Uzmanı Teslim etti" }).waitFor();
  // Kapatılan sahnenin ekran kartını bırakması hata sayılmaz.
  await page.waitForTimeout(800);
  assert.equal(await page.getByText("2D görünüm açıldı.").count(), 0);
  assert.deepEqual(errors, []);
});

test("Kamera klavye, düğme ve fareyle hareket eder, baştan göster ilk görünüme döner", async (context) => {
  const { page, errors } = await openScene(context);
  const name = "Genel Müdür";
  const first = await place(page, name);
  const scene = page.getByRole("group", { name: /^3D ofis\./ });
  const moved = async (work, label) => {
    const from = await place(page, name);
    await work();
    await until(async () => String(await place(page, name)) !== String(from), label);
  };
  await scene.focus();
  for (const key of ["ArrowRight", "+", "-", "q", "e", "ArrowUp"]) await moved(() => page.keyboard.press(key), key);
  for (const button of ["Yakınlaştır", "Uzaklaştır", "Sola döndür", "Sağa döndür"]) await moved(() => page.getByRole("button", { name: button }).click(), button);
  const box = await page.locator(".scene").boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height - 60];
  await moved(async () => { await page.mouse.move(x, y); await page.mouse.wheel(0, -240); }, "tekerlek");
  for (const button of ["left", "right"]) {
    await moved(async () => {
      await page.mouse.move(x, y);
      await page.mouse.down({ button });
      await page.mouse.move(x - 60, y - 30, { steps: 4 });
      await page.mouse.up({ button });
    }, button);
  }
  // Sürükleme seçim yapmaz.
  assert.equal(await panelOf(page).count(), 0);
  await page.getByRole("button", { name: "Baştan göster" }).click();
  await until(async () => String(await place(page, name)) === String(first), "ilk görünüm");
  assert.deepEqual(errors, []);
});

test("Hareket azaltılınca karakter yürümeden doğrudan yerine geçer", async (context) => {
  const { page, workspace } = await openScene(context);
  const name = "Genel Müdür";
  const desk = await place(page, name);
  workspace.engine.createTask({ request: "Tanıtım", scenario: "belirsiz" });
  await tag(page, name).getByText("Seni bekliyor").waitFor();
  await until(async () => String(await place(page, name)) !== String(desk), "görüşme odası");
  const seat = await place(page, name);
  await page.waitForTimeout(400);
  assert.deepEqual(await place(page, name), seat);
});

test("Boştaki ajanlar arada masasından kalkar, etiketi ve panelindeki durum değişmez", async (context) => {
  const { page, errors } = await openScene(context, { reducedMotion: "no-preference" });
  await page.getByRole("combobox", { name: "Ajan", exact: true }).selectOption("genel-mudur");
  const names = await page.locator(".tag-name").allTextContents();
  // İlk kalkış birkaç saniye içindedir. Ekran kartı yoksa sahnedeki zaman daha yavaş akar.
  await page.waitForFunction(() => {
    const places = [...document.querySelectorAll(".tag")].map((item) => item.getBoundingClientRect());
    window.first ??= places;
    return places.some(({ x, y }, index) => Math.hypot(x - window.first[index].x, y - window.first[index].y) > 60);
  }, null, { timeout: 90_000, polling: 250 });
  assert.deepEqual(await page.locator(".tag-name").allTextContents(), names);
  assert.equal(await page.locator(".tag-state", { hasText: "Boşta" }).count(), 20);
  await panelOf(page).locator("dd", { hasText: "Boşta" }).waitFor();
  assert.deepEqual(errors, []);
});

test("WebGL yoksa ofis 2D açılır, sahne sonradan durursa 2D görünüme geçer", async (context) => {
  const { page, go } = await openPanel(context, browser);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("webgl-yok")) return;
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return type.startsWith("webgl") ? null : original.call(this, type, ...rest); };
  });
  const switcher = page.getByRole("group", { name: "Görünüm" });
  await page.evaluate(() => {
    sessionStorage.setItem("webgl-yok", "1");
    localStorage.setItem("ai-office-ofis", "3d");
    localStorage.setItem("ai-office-kalite", "dusuk");
  });
  await go("ofis");
  await page.reload();
  await page.getByText("Bu tarayıcı 3D görünümü desteklemiyor.").waitFor();
  assert.equal(await switcher.getByRole("button", { name: "3D" }).isDisabled(), true);
  assert.equal(await page.locator(".desk").count(), 20);
  await page.getByRole("button", { name: /^QA Engineer/ }).click();
  await panelOf(page).getByRole("button", { name: "Görev ver" }).click();
  await page.getByRole("dialog").waitFor();

  await page.evaluate(() => sessionStorage.removeItem("webgl-yok"));
  await page.reload();
  await page.locator(".tag").first().waitFor(slow);
  await page.evaluate(() => document.querySelector(".scene canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
  await page.getByText("2D görünüm açıldı.").waitFor();
  assert.equal(await page.locator(".desk").count(), 20);
  await choose(page, "3D");
  await page.locator(".tag").first().waitFor(slow);
});

test("3D dosyaları yalnızca ofis 3D açılınca indirilir, dosya açılamazsa 2D gösterilir", async (context) => {
  const { page, go } = await openPanel(context, browser);
  const seen = [];
  page.on("request", (request) => seen.push(request.url()));
  await page.evaluate(() => localStorage.setItem("ai-office-ofis", "2d"));
  await go("ofis");
  await page.locator(".desk").first().waitFor();
  await go("gorevler");
  assert.equal(seen.some((url) => /scene|\.glb|\.bin|isik-|izgara-/.test(url)), false);
  await page.route("**/*.glb", (route) => route.abort());
  await go("ofis");
  await choose(page, "3D");
  await page.getByText("2D görünüm açıldı.").waitFor(slow);
  assert.ok(seen.some((url) => url.endsWith(".glb")));
  assert.equal(await page.locator(".desk").count(), 20);
});

test("Ofis menüsü seçimi tamamlanmadan WebGL başlatılmaz", async context => {
  const { page } = await openPanel(context, browser);
  await page.evaluate(() => {
    const nav = document.getElementById("sidebar");
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (!type.startsWith("webgl")) return original.call(this, type, ...rest);
      nav.dataset.probe ??= nav.getAnimations({ subtree: true })
        .some(a => a instanceof CSSTransition && a.playState === "running") ? "geçiş" : "hazır";
      return null;
    };
  });
  await page.getByRole("navigation").getByRole("link", { name: "Ofis", exact: true }).click();
  await page.getByRole("heading", { name: "Ofis", exact: true }).waitFor();
  assert.equal(await page.locator("#sidebar").getAttribute("data-probe"), "hazır");
});
