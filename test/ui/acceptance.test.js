// Faz 11 kabul senaryolarının panel tarafı.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { tempFolder, until } from "../helpers.js";
import { launch, openPanel } from "./browser.js";

let browser;
before(async () => { browser = await launch(); });
after(() => browser?.close());

test("Kapalı ve onaya bağlı yetenekler Ayarlar ekranında nedenleriyle görünür", async (context) => {
  for (const mode of ["demo", "gercek"]) {
    const { page, go, errors } = await openPanel(context, browser, { mode });
    await go("ajanlar/backend-developer");
    await page.getByRole("link", { name: "Ajanlar ne yapabilir?" }).click();
    const list = page.locator("section", { has: page.getByRole("heading", { name: "Ajanlar ne yapabilir?" }) });
    const state = (title) => list.getByRole("listitem").filter({ hasText: title }).locator(".access").innerText();
    for (const title of ["Bilgisayarındaki dosyaları okuma ve değiştirme", "Windows komutları ve kurulu programlar", "İnternette serbest gezinme", "Ücretli kullanım"]) {
      assert.equal(await state(title), "Kapalı", title);
    }
    for (const title of ["Dışarı ileti gönderme", "Zamanı gelen gerçek işi başlatma", "Kalıcı silme ve yetki genişletme", "Web araması, görsel, şema ve hesabındaki araçlar"]) {
      assert.equal(await state(title), "Onayınla", title);
    }
    assert.equal(await state("Yazılı işler"), "Açık");
    assert.equal(await state("Blender ile 3D model kurma"), "Açık");
    assert.equal(await state("Yerel JavaScript aracı"), "Açık");
    assert.deepEqual(errors, []);
  }
});

test("Yedekten dönüş panelden yapılır, yeniden açılışta eski veri gelir ve hiçbir iş kendiliğinden başlamaz", async (context) => {
  const root = tempFolder(context);
  const first = await openPanel(context, browser, { root });
  const { page, go, workspace } = first;
  const task = workspace.engine.createTask({ request: "Yedekteki iş", agentId: "is-analisti" });
  await until(() => workspace.views.getTask("genel", task).status === "completed");
  const waiting = workspace.engine.createTask({ request: "Yarım kalan iş", agentId: "is-analisti", scenario: "yavas" });
  await until(() => workspace.views.getTask("genel", waiting).status === "running");
  await go("ayarlar");
  await page.getByRole("button", { name: "Şimdi yedekle" }).click();
  await page.getByText("elle alındı").waitFor();
  const later = workspace.engine.createTask({ request: "Yedekten sonraki iş", agentId: "icerik-ureticisi" });
  await page.locator("li", { hasText: "elle alındı" }).getByRole("button", { name: /^Geri yüklemeye hazırla/ }).click();
  await page.getByRole("heading", { name: "Kullanılan veri" }).waitFor();
  await page.getByRole("button", { name: /^Sonraki açılışta kullan: .*yedeğinin kopyası/ }).click();
  await page.getByText("Seçimin AI Office yeniden başlatılınca uygulanacak.").waitFor();
  assert.equal(workspace.views.getTask("genel", later).request, "Yedekten sonraki iş");
  await first.stop();
  await workspace.close();

  const second = await openPanel(context, browser, { root });
  await second.page.getByText("Tüm işlemler durduruldu.").first().waitFor();
  await second.go("gorevler");
  await second.page.getByRole("region", { name: "Tamamlandı, 1 görev" }).getByText("Yedekteki iş").waitFor();
  await second.page.getByRole("region", { name: "Bekliyor, 1 görev" }).getByText("Yarım kalan iş").waitFor();
  assert.equal(await second.page.getByText("Yedekten sonraki iş").count(), 0);
  assert.equal(second.workspace.db.prepare("SELECT COUNT(*) AS n FROM runs WHERE status = 'running'").get().n, 0);
  // Önceki veri silinmez, aynı ekrandan geri seçilir.
  await second.go("ayarlar");
  await second.page.getByRole("button", { name: "Sonraki açılışta kullan: Ana veri" }).click();
  await second.page.getByText("Seçimin AI Office yeniden başlatılınca uygulanacak.").waitFor();
  await second.stop();
  await second.workspace.close();

  const third = await openPanel(context, browser, { root });
  await third.go("gorevler");
  await third.page.getByText("Yedekten sonraki iş").waitFor();
  await third.stop();
  await third.workspace.close();
  assert.deepEqual([...first.errors, ...second.errors, ...third.errors], []);
});

test("1.000 görevli projede görev ekranı hızlı açılır ve yoğun değişiklik sırasında güncel kalır", async (context) => {
  const { page, go, workspace, errors } = await openPanel(context, browser);
  const { db, engine } = workspace;
  workspace.stopAll();
  db.exec("PRAGMA synchronous = OFF");
  for (let index = 0; index < 1_000; index += 1) engine.createTask({ request: `Görev ${index}`, agentId: "is-analisti" });
  db.exec("UPDATE steps SET status = 'completed', output = 'Hazır', output_version = 1; UPDATE tasks SET status = 'completed', finished_at = updated_at;");
  await page.reload();
  await page.getByRole("heading", { level: 1, name: "Genel bakış" }).waitFor();
  const start = performance.now();
  await go("gorevler");
  await page.getByRole("region", { name: "Tamamlandı, 1000 görev" }).waitFor();
  const opened = performance.now() - start;
  assert.ok(opened < 2_000, `Ekran ${Math.round(opened)} ms sürdü`);
  await page.getByText("975 eski görev daha var.").waitFor();
  assert.ok(await page.locator(".kanban .card").count() <= 25);

  // Değişiklik bildirimi hiç durmasa da ekran yeni işi gösterir.
  engine.clearStop();
  const noise = setInterval(workspace.changes.touch, 10);
  try {
    engine.createTask({ request: "Yoğunlukta biten iş", agentId: "is-analisti" });
    await page.getByRole("region", { name: "Tamamlandı, 1001 görev" }).getByText("Yoğunlukta biten iş").waitFor({ timeout: 4_000 });
  } finally {
    clearInterval(noise);
  }
  context.diagnostic(`Görev ekranı ${Math.round(opened)} ms`);
  assert.deepEqual(errors, []);
});
