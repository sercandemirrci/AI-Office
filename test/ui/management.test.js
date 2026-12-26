import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { launch, openPanel } from "./browser.js";
import { until } from "../helpers.js";
const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
let browser;
before(async () => {
  browser = await launch();
});
after(() => browser?.close());
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
test("Görüşme odasından bütün ekip çağrılır, toplantı ve konuşmalar sonradan bulunur", async (t) => {
  const { go, page, workspace, errors } = await openPanel(t, browser);

  await go("ofis");
  await page.locator(".tag").first().waitFor({ timeout: 45000 });
  await page.getByLabel("Manzaraya git").selectOption("2");
  await click(page, "Baştan göster");
  await click(page, "Görüşme odasında toplantı başlat");
  if(await page.getByText("Yürüyüşü atla",{exact:true}).isVisible())await click(page,"Yürüyüşü atla");
  await page.locator(".assembly-score[data-ready=true]").waitFor({ timeout: 30000 });
  assert.match(await page.locator(".assembly-score").innerText(), /20\/20/);
  assert.equal(workspace.views.listTasks("genel").length, 0);
  await click(page, "Toplantıyı küçült");
  await page.locator(".rally-return").click();
  const question = page.getByLabel("Ofise seslen");
  await question.fill("Logomuzun rengi ne olmalı?");
  await page.getByText(/Yanıtlayacak: Grafik Tasarımcı · Söz alabilir: Marka Yöneticisi/).waitFor();
  await page.getByLabel("Kime").selectOption({ label: "Marka Yöneticisi" });
  await page.getByText(/Yanıtlayacak: Marka Yöneticisi/).waitFor();
  await page.getByLabel("Kime").selectOption("");
  await question.fill("Ürün hedefimiz nedir?");
  await question.press("Shift+Enter");
  assert.equal(await question.inputValue(), "Ürün hedefimiz nedir?\n");
  await question.press("Enter");
  const chat = page.getByRole("log", { name: "Toplantı sohbeti" });
  await chat.locator(".mine").getByText("Ürün hedefimiz nedir?").waitFor();
  await chat.locator(".theirs").getByText(/Bu benim alanım/).waitFor({ timeout: 25000 });
  await until(() => page.getByRole("button", { name: "Soruyu durdur" }).count().then((n) => n === 0));
  await question.fill("Logomuz ve sitemizin rengi nasıl olsun?");
  await question.press("Enter");
  await until(async () => (await chat.locator("li").count()) === 2);
  await chat.locator("li").last().getByText("Marka Yöneticisi dinledi, ekleyecek yeni bir şeyi yok.").waitFor({ timeout: 25000 });
  assert.equal(await chat.locator(".mine").count(), 2);
  assert.deepEqual(await chat.locator("li").last().locator(".who").allInnerTexts().then((all) => all.slice(1)), ["Grafik Tasarımcı", "UI/UX Designer"]);
  await page.evaluate(axe);
  assert.deepEqual(await page.evaluate(async () => (await window.axe.run(".rally")).violations.map((v) => v.id + " " + v.nodes[0].html.slice(0, 120))), []);
  await click(page, "Toplantıyı bitir");
  await page.waitForFunction(() => document.querySelectorAll('.tag[data-at-desk="true"]').length === 20, null, {timeout:45000});
  await go("toplantilar");
  await page.getByLabel("Konuşmalarda ara").fill("hedefimiz");
  await page.locator(".history details summary").last().click();
  await page
    .locator(".history details")
    .last()
    .getByText(/Bu benim alanım/)
    .waitFor();
  await go("ceo");

  await page.locator(".load-row").first().waitFor();
  await click(page, "Son 30 gün");
  assert.equal(await page.locator(".trend>div").count(), 30);
  assert.deepEqual(errors, []);
});
test("Uzman, araştırma defteri ve dosya bazlı geri alma", async (t) => {
  const { go, page, workspace, errors } = await openPanel(t, browser);
  await go("ajanlar");
  await page.getByText(/Uzman kataloğu/).click();
  await click(page, "Veri Analisti rolünü ekle");
  await click(page, "Ajanı ekle");
  await page.getByRole("heading", { name: "Veri Analisti", exact: true }).waitFor();
  assert.deepEqual(workspace.office.listAgents().find((a) => a.name === "Veri Analisti").permissions, []);
  await go("arastirma");
  await page.getByLabel("Arama metni").fill("Veri görselleştirme");
  await click(page, "Demo araması yap");
  await page.getByLabel("Kaynak listesine ekle").check();
  await click(page, "Yerelde sakla");
  await page.getByText("Araştırma · Veri görselleştirme", { exact: false }).first().waitFor();
  assert.equal(workspace.memory.list("genel")[0].sensitivity, "gizli");
  const save = workspace.db.prepare("INSERT INTO studio VALUES('genel',?,?,?,?)");
  for (const version of [1, 2])
    save.run(
      version,
      "Kayıt " + version,
      JSON.stringify(["a.txt", "b.txt"].map((path) => ({ path, content: String(version) }))),
      new Date().toISOString(),
    );
  await go("surumler");
  await click(page, "a.txt dosyasını v1 sürümünden al");
  await click(page, "Yeni sürüm olarak geri al");
  const latest = await until(() => workspace.db.prepare("SELECT files FROM studio WHERE version=3").get());
  assert.deepEqual(
    JSON.parse(latest.files).map((f) => f.content),
    ["1", "2"],
  );
  await click(page, "v2 sürümünü geri al");
  await click(page, "Yeni sürüm olarak geri al");
  const restored = await until(() => workspace.db.prepare("SELECT files FROM studio WHERE version=4").get());
  assert.deepEqual(
    JSON.parse(restored.files).map((f) => f.content),
    ["2", "2"],
  );
  assert.deepEqual(errors, []);
});

test("Toplu model ayarı korunurken bir ajan kendi model ve eforunu kullanır", async t=>{
  const {go,page,workspace,errors}=await openPanel(t,browser);
  await go("ajanlar");
  await click(page,"Model ve efor");
  const dialog=page.getByRole("dialog");
  await dialog.getByLabel("Model",{exact:true}).selectOption("gpt-6.2-sol");
  await dialog.getByLabel("Efor",{exact:true}).selectOption("medium");
  await dialog.getByLabel("Uygulanacak ajanlar").selectOption("all");
  await click(dialog,"Ayarları uygula");
  await page.getByText(/20 ajanın model ve efor ayarları/).waitFor();
  assert.ok(workspace.office.listAgents().every(a=>a.inference.model==="gpt-6.2-sol"&&a.inference.effort==="medium"));
  await page.getByRole("link",{name:"Frontend Developer",exact:true}).click();
  await page.getByLabel("Sağlayıcı",{exact:true}).selectOption("claude");
  await page.getByLabel("Model",{exact:true}).selectOption("sonnet");
  await page.getByLabel("Efor",{exact:true}).selectOption("high");
  await click(page,"Değişiklikleri kaydet");
  await until(()=>workspace.office.getAgent("frontend-developer").inference.model==="sonnet");
  await page.reload();
  await page.getByLabel("Efor",{exact:true}).waitFor();
  assert.equal(await page.getByLabel("Efor",{exact:true}).inputValue(),"high");
  assert.equal(await page.getByLabel("Model",{exact:true}).inputValue(),"sonnet");
  assert.equal(workspace.office.getAgent("genel-mudur").inference.effort,"medium");
  assert.deepEqual(errors,[]);
});
