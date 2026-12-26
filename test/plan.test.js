import assert from "node:assert/strict";
import test from "node:test";
import { createOffice } from "../src/server/office/agents.ts";
import { checkPlan } from "../src/server/tasks/plan.ts";
import { normalizeScope, scopesOverlap } from "../src/server/tasks/scope.ts";
import { openTemp } from "./helpers.js";

const step = (id, extra = {}) => ({
  id, rol: "is-analisti", amac: "Yaz", kabul: "Hazır", zorluk: "kolay", oncelik: 2, bagimliliklar: [], sure_dk: 2,
  yetkiler: ["oku"], yazma_alani: [], inceleme: false, ...extra,
});

test("Geçerli plan kabul edilir, hatalı planlar modelden bağımsız reddedilir", (context) => {
  const office = createOffice(openTemp(context));
  office.setAgentStatus("seo-uzmani", "disabled");
  const agents = office.listAgents();
  const check = (...steps) => checkPlan(steps, agents);
  assert.deepEqual(check(step("a"), step("b", { bagimliliklar: ["a"] })), { ok: true, scopes: [[], []] });
  const rejected = {
    "adım yok": [],
    "en fazla 6": Array.from({ length: 7 }, (_, index) => step(`a${index}`)),
    yineleniyor: [step("a"), step("a")],
    döngü: [step("a", { bagimliliklar: ["c"] }), step("b", { bagimliliklar: ["a"] }), step("c", { bagimliliklar: ["b"] })],
    "bilinmeyen bir adıma": [step("a", { bagimliliklar: ["yok"] })],
    "etkin değil veya bulunamadı": [step("a", { rol: "seo-uzmani" })],
    "sahip olmadığı bir yetki": [step("a", { yetkiler: ["dal"] })],
    "Genel Müdür": [step("a", { rol: "genel-mudur", yetkiler: [] })],
    "yazma alanına": [step("a", { yazma_alani: ["src"] })],
    "süresi sınır": [step("a", { sure_dk: 6 })],
    "toplam süre": Array.from({ length: 5 }, (_, index) => step(`a${index}`, { sure_dk: 5 })),
    "kimliği uygun değil": [step("../a")],
    "koşulu boş": [step("a", { kabul: " " })],
  };
  for (const [reason, steps] of Object.entries(rejected)) {
    const result = check(...steps);
    assert.equal(result.ok, false, reason);
    assert.match(result.reason, new RegExp(reason));
  }
  assert.match(check(step("a", { bagimliliklar: ["a"] })).reason, /döngü/);
});

test("Belirsiz yazma alanı, dal yetkili rolde projenin tamamını kapsar", (context) => {
  const agents = createOffice(openTemp(context)).listAgents();
  const scopes = (rol, yazma_alani) => checkPlan([step("a", { rol, yazma_alani })], agents).scopes;
  assert.deepEqual(scopes("backend-developer", null), [[""]]);
  assert.deepEqual(scopes("is-analisti", null), [[]]);
  assert.deepEqual(scopes("backend-developer", ["src\\Server", "SRC/server/"]), [["src/server"]]);
});

test("Windows yol yazımları tek biçime çevrilir, kapsam dışı yollar reddedilir", () => {
  assert.equal(normalizeScope(".\\Src\\\\Web/"), "src/web");
  assert.equal(normalizeScope("."), "");
  const unsafe = [
    "", "../x", "a/../../x", "C:\\x", "c:x", "\\\\sunucu\\pay", "/x", "a:akis", "nul", "a/COM1.txt", "a/b. ", "a./b", "PROGRA~1", "a*", "a\u0000b",
  ];
  for (const path of unsafe) assert.equal(normalizeScope(path), null, JSON.stringify(path));
  assert.equal(scopesOverlap("src", "src/web"), true);
  assert.equal(scopesOverlap("src", "src2"), false);
  assert.equal(scopesOverlap("", "docs"), true);
});
