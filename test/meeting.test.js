import assert from "node:assert/strict";
import test from "node:test";
import { departments, roles } from "../src/server/office/catalog.ts";
import { guestOf, isPass, pickSpeakers, turnsFor } from "../src/server/projects/speakers.ts";
import { openServer, until } from "./helpers.js";

const base = "/api/projects/genel";
const pick = (question, options) => {
  const { lead, others } = pickSpeakers(question, roles, { departments, ...options });
  return [lead, ...others];
};

test("Soru konunun sahibine gider, yalnızca ilgili kişiler söz alabilir", () => {
  assert.deepEqual(pick("Logomuzun rengi ne olmalı?"), ["grafik-tasarimci", "marka-yoneticisi", "ui-ux-designer"]);
  assert.equal(pick("Sitemiz neden yavaş açılıyor?")[0], "frontend-developer");
  assert.equal(pick("Müşteri şifrelerini nasıl saklayacağız?")[0], "security-engineer");
  assert.equal(pick("Ürünün fiyatını nasıl belirleriz?")[0], "satis-uzmani");
  assert.equal(pick("KOTAMIZ NE DURUMDA")[0], "maliyet-analisti");
  assert.deepEqual(pick("INSTAGRAM icin ne paylasalim"), ["sosyal-medya-uzmani"]);
  // Yumuşayan kökler tanınır, başı benzeyen kelimeler karışmaz.
  assert.deepEqual(pick("Rengi beğenmedim"), ["grafik-tasarimci", "ui-ux-designer", "marka-yoneticisi"]);
  for (const text of ["Bugün neyi konuşalım?", "Hizmet verir misiniz?"]) assert.deepEqual(pick(text), ["genel-mudur"]);
  // Yirmi kişilik ekipte bir soru en çok üç kişiyi sıraya alır.
  for (const text of ["site tasarım marka reklam içerik seo satış veri api test güvenlik", "Yazılım birimi ne düşünüyor?"]) assert.equal(pick(text).length, 3);
  assert.deepEqual(new Set(pick("Yazılım birimi ne düşünüyor?").map((id) => roles.find((role) => role.id === id).departmentId)), new Set(["yazilim"]));
});

test("Adı söylenen veya seçilen kişi yanıtlar, konusuz soru sohbeti sürdürür", () => {
  assert.deepEqual(pick("SEO Uzmanı ve Frontend Developer, başlıklar nasıl olsun?"), ["seo-uzmani", "frontend-developer"]);
  assert.equal(pick("Logo nasıl olsun?", { to: "satis-uzmani" })[0], "satis-uzmani");
  assert.equal(pick("Logo nasıl olsun?", { to: "odada-olmayan" })[0], "grafik-tasarimci");
  assert.deepEqual(pick("merhaba arkadaşlar, nasılsınız?"), ["genel-mudur"]);
  assert.deepEqual(pick("Peki neden?", { last: "maliyet-analisti" }), ["maliyet-analisti"]);
  const everyone = pick("Herkes fikrini söylesin, ne yapalım?");
  assert.equal(everyone.length, 4);
  assert.equal(new Set(everyone.map((id) => roles.find((role) => role.id === id).departmentId)).size, 4);
  // Kullanıcının eklediği rol, uzmanlık alanıyla bulunur.
  const team = [...roles, { id: "x", name: "Hukuk Danışmanı", expertise: "Sözleşme ve mevzuat", departmentId: "yonetim" }];
  assert.equal(pickSpeakers("Mevzuata uygun mu?", team).lead, "x");
  assert.equal(pickSpeakers("Soru", []), null);
});

test("Söz verme yalnızca odadaki ve konuşmamış tek kişiyi çağırır", () => {
  const guest = (text, present = []) => guestOf(text, roles, present);
  assert.equal(guest("Bunu @Backend Developer daha iyi bilir."), "backend-developer");
  assert.equal(guest("Bunu Backend Developer daha iyi bilir."), null);
  assert.equal(guest("bilgi@backend.com ve @Bilinmeyen Kişi"), null);
  assert.equal(guest("@Backend Developer anlatsın", ["backend-developer"]), null);
  assert.equal(guest("@Backend Developer ve @QA Engineer", ["backend-developer"]), "qa-engineer");
  assert.ok(isPass("PAS") && isPass(" pas. "));
  assert.ok(!isPass("Pasta dükkânı") && !isPass("PAS, ama bir risk var") && !isPass(null));
  const [lead, other] = turnsFor({ lead: "seo-uzmani", others: ["frontend-developer"] }, roles);
  assert.match(lead.goal, /Senden sonra söz alabilecekler: Frontend Developer/);
  assert.doesNotMatch(lead.goal.split("Liste:")[1], /Frontend Developer|SEO Uzmanı/);
  assert.match(other.goal, /SEO Uzmanı.*yalnızca PAS yaz/);
});

test("Toplantı sohbeti: muhatap yanıtlar, ilgili kişi geçer, çağrılan kişi konuşur, sonraki soru bağlamı taşır", async (t) => {
  const seen = [];
  const answers = {
    "Frontend Developer": "Görselleri küçültelim. Sunucu süresini @DevOps Engineer ölçsün, sonra @Satış Uzmanı da baksın.",
    "SEO Uzmanı": "PAS", "Backend Developer": "Önbellek de gerekir.", "DevOps Engineer": "Ölçerim. @QA Engineer da baksın.",
  };
  const adapter = { name: "demo", model: "sahte", run: async (request) => {
    seen.push(request);
    return { status: "completed", data: { ozet: answers[request.role] ?? "Tamam." }, detail: null, usage: null, durationMs: 0, retryable: false, closed: true };
  } };
  const { workspace, call } = openServer(t, "demo", { adapterFor: () => adapter });
  await workspace.start();
  const { id } = (await call("POST", base + "/rooms/assembly", { title: "Site" })).json();
  const url = `${base}/rooms/${id}`;
  const ask = async (question, extra = {}) => {
    const { version } = (await call("GET", url)).json();
    const response = await call("POST", url + "/rounds", { version, question, vote: false, ...extra });
    if (response.statusCode !== 200) return response;
    const task = response.json().id;
    await until(() => workspace.views.getTask("genel", task).status === "completed");
    return (await call("GET", url)).json().rounds[0];
  };

  const first = await ask("Sitemiz neden yavaş açılıyor?");
  assert.deepEqual(first.steps.map((step) => step.agent), ["frontend-developer", "seo-uzmani", "backend-developer", "devops-engineer"]);
  const guest = seen.at(-1);
  assert.match(guest.task, /Frontend Developer bu konuda sana söz verdi/);
  assert.match(guest.task, /\[Backend Developer\]\nÖnbellek/);
  // Geçen kişinin boş sözü sonrakilere taşınmaz.
  assert.doesNotMatch(guest.task, /\[SEO Uzmanı\]/);
  assert.ok(seen.every((request) => request.tools.length === 0));

  const second = await ask("Peki neden?");
  assert.equal(second.steps[0].agent, "frontend-developer");
  assert.match(seen[4].task, /Kullanıcı: Sitemiz neden yavaş açılıyor\?\nFrontend Developer: Görselleri/);
  assert.doesNotMatch(seen[4].task, /SEO Uzmanı: PAS/);
  assert.equal((await ask("Fikrin ne?", { to: "genel-mudur" })).steps[0].agent, "genel-mudur");
  assert.equal((await ask("Fikrin ne?", { to: "yok" })).statusCode, 400);
});
