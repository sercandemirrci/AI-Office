import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createOffice } from "../src/server/office/agents.ts";
import { departments, roles } from "../src/server/office/catalog.ts";
import { playbooks, specialists } from "../src/server/office/playbooks.ts";
import { openDatabase, schemaVersion, starterSpecialist } from "../src/server/office/database.ts";
import { createRuns } from "../src/server/office/runs.ts";
import { seedLegacyAgent, createTestEngine, openTemp, tempFile, until } from "./helpers.js";

const permissionLabels = {
  "Görev özeti": "gorev_ozeti", "rol kataloğu": "rol_katalogu", "şemalı plan": "plan", "Kullanım özetlerini oku": "kullanim_ozeti",
  Oku: "oku", Taslak: "taslak", Dal: "dal", Test: "test", Araştır: "arastir", "onaylı görsel araç": "gorsel",
};
const refuses = (statusCode) => (error) => error.statusCode === statusCode;
const newAgent = { name: "Veri Analisti", departmentId: "yonetim", expertise: "Veri", instruction: "Veriyi özetle.", provider: "claude" };

test("Kurulan 20 rol ve dört departman belgedeki tabloyla aynıdır", (context) => {
  const office = createOffice(openTemp(context));
  const names = new Map(departments.map((item) => [item.id, item.name]));
  const table = readFileSync(new URL("../docs/03_Ajan_Organizasyonu.md", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => /^\| \d\d \|/.test(line))
    .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()))
    .map(([, department, name, provider, summary, allowed]) => ({
      name, department, provider: provider.toLowerCase(), summary,
      permissions: allowed.split(/, | ve /).map((label) => permissionLabels[label] ?? `bilinmiyor: ${label}`),
    }));
  assert.equal(table.length, 20);
  assert.deepEqual(
    office.listAgents().map((item) => ({
      name: item.name, department: names.get(item.departmentId), provider: item.provider,
      summary: roles.find((role) => role.id === item.id).summary, permissions: item.permissions,
    })),
    table,
  );
  for (const agent of office.listAgents()) assert.equal(agent.instruction, playbooks[agent.id].instruction, agent.id);
  assert.deepEqual(office.listDepartments().map((item) => item.name), ["Yönetim", "Yazılım", "Tasarım", "Pazarlama"]);
});

test("Yeni gerçek kurulum 3D Teknik Sanatçı ile gelir, var olan veri ve demo değişmez", (context) => {
  const file = tempFile(context);
  let db = openDatabase(file, "gercek");
  const office = createOffice(db);
  const agent = office.listAgents().at(-1);
  const standard = specialists.find((item) => item.name === starterSpecialist.name);
  assert.equal(office.listAgents().length, 21);
  assert.deepEqual([agent.id, agent.name, agent.departmentId, agent.provider, agent.status], [starterSpecialist.id, standard.name, "tasarim", "codex", "active"]);
  assert.deepEqual([agent.instruction, agent.expertise, agent.permissions], [standard.instruction, standard.expertise, []]);
  assert.deepEqual(db.prepare("SELECT connection_id AS id, tool, mode FROM agent_tools WHERE agent_id = ?").all(agent.id).map((row) => ({ ...row })),
    [{ id: "blender", tool: "render_scene", mode: "otomatik" }]);
  // Yeniden açılışta arşivlenen uzman geri gelmez veya ikinci kez eklenmez.
  office.setAgentStatus(agent.id, "archived");
  db.close();
  db = openDatabase(file, "gercek");
  assert.deepEqual([createOffice(db).listAgents().length, createOffice(db).getAgent(agent.id).status], [21, "archived"]);
  db.close();
  // Eski sürümle kurulmuş veritabanı güncellenince ekip aynı kalır.
  const old = tempFile(context);
  openDatabase(old, "gercek", schemaVersion - 1).close();
  db = openDatabase(old, "gercek");
  assert.equal(createOffice(db).listAgents().length, 20);
  db.close();
  assert.equal(createOffice(openTemp(context)).listAgents().length, 20);
});

test("Düzenleme yeni sürüm oluşturur, sağlayıcı değişimi izinleri korur", (context) => {
  const db = openTemp(context);
  const office = createOffice(db);
  const before = office.getAgent("frontend-developer");
  const after = office.updateAgent("frontend-developer", 1, { provider: "claude" });
  assert.equal(after.version, 2);
  assert.equal(after.provider, "claude");
  assert.deepEqual(after.permissions, before.permissions);
  assert.equal(office.listVersions("frontend-developer").at(-1).provider, "codex");
  assert.throws(() => office.updateAgent("frontend-developer", 1, { name: "Eski" }), refuses(409));
  assert.throws(() => db.exec("UPDATE agent_versions SET instruction = 'x'"), /değiştirilemez/);
  assert.throws(() => db.exec("DELETE FROM agent_versions"), /silinemez/);
});

test("Yetki daraltılır, üst sınıra kadar geri açılır ve genişletilemez", (context) => {
  const office = createOffice(openTemp(context));
  assert.deepEqual(office.updateAgent("qa-engineer", 1, { permissions: ["oku"] }).permissions, ["oku"]);
  assert.deepEqual(office.updateAgent("qa-engineer", 2, { permissions: ["oku", "test"] }).permissions, ["oku", "test"]);
  assert.throws(() => office.updateAgent("qa-engineer", 3, { permissions: ["oku", "dal"] }), refuses(403));
  assert.equal(office.getAgent("qa-engineer").version, 3);
  const created = office.createAgent(newAgent);
  assert.deepEqual(created.permissions, []);
  assert.throws(() => office.updateAgent(created.id, 1, { permissions: ["oku"] }), refuses(403));
});

test("Ad çakışması Türkçe büyük/küçük harfle yakalanır", (context) => {
  const office = createOffice(openTemp(context));
  assert.throws(() => office.createAgent({ ...newAgent, name: "İŞ ANALİSTİ" }), refuses(409));
  assert.throws(() => office.createAgent({ ...newAgent, name: "   " }), refuses(400));
  assert.throws(() => office.createAgent({ ...newAgent, departmentId: "yok" }), refuses(404));
  assert.throws(() => office.createDepartment("YAZILIM"), refuses(409));
  assert.equal(office.listAgents().length, 20);
});

test("Departman eklenir, yeniden adlandırılır ve yalnızca boşken arşivlenir", (context) => {
  const office = createOffice(openTemp(context));
  const { id } = office.createDepartment("Hukuk");
  assert.equal(office.updateDepartment(id, { name: "Hukuk ve Uyum" }).name, "Hukuk ve Uyum");
  const agent = office.createAgent({ ...newAgent, departmentId: id });
  assert.throws(() => office.updateDepartment(id, { status: "archived" }), refuses(409));
  office.setAgentStatus(agent.id, "archived");
  assert.equal(office.updateDepartment(id, { status: "archived" }).status, "archived");
  assert.throws(() => office.setAgentStatus(agent.id, "active"), refuses(409));
  assert.throws(() => office.createAgent({ ...newAgent, departmentId: id }), refuses(409));
});

test("Etkin olmayan ajan görev alamaz, eski geçmişi ve sürümü kalır", async (context) => {
  const db = openTemp(context);
  const { office, engine, view } = createTestEngine(context, db);
  const runs = createRuns(db, office);
  await engine.start();
  const finish = async () => {
    const id = engine.createTask({ request: "Site yapısını incele", agentId: "seo-uzmani" });
    return until(() => view(id).status === "completed" && view(id));
  };
  await finish();
  office.updateAgent("seo-uzmani", 1, { name: "Arama Uzmanı" });
  for (const status of ["disabled", "archived"]) {
    office.setAgentStatus("seo-uzmani", status);
    assert.throws(() => engine.createTask({ request: "Yeni iş", agentId: "seo-uzmani" }), refuses(409));
  }
  assert.deepEqual(runs.listRuns("genel", "seo-uzmani").map((item) => item.agentVersion), [1]);
  assert.equal(office.listVersions("seo-uzmani").at(-1).name, "SEO Uzmanı");
  assert.throws(() => office.updateAgent("seo-uzmani", 2, { name: "X" }), refuses(409));
  office.setAgentStatus("seo-uzmani", "active");
  assert.deepEqual((await finish()).report.roles, ["Arama Uzmanı"]);
});

test("Demo aynı girdide aynı sonucu verir ve 19 uzman rolünde çalışır", async (context) => {
  const { office, engine, view } = createTestEngine(context, openTemp(context));
  await engine.start();
  // Genel Müdür iş üstlenmez, dağıtır. Onun yolu motor testlerindedir.
  const agents = office.listAgents().filter((agent) => agent.id !== "genel-mudur");
  const start = () => agents.map((agent) => engine.createTask({ request: "Haftalık özeti hazırla", agentId: agent.id }));
  const results = await Promise.all([...start(), ...start()].map((id) => until(() => view(id).status === "completed" && view(id).report)));
  const stable = ({ results: [item], usage }) => ({ output: item.output, usage });
  assert.equal(results.length, 38);
  agents.forEach((agent, index) => {
    assert.deepEqual(stable(results[index]), stable(results[index + 19]));
    assert.match(results[index].results[0].output, new RegExp(agent.name.replace("/", "\\/")));
    assert.equal(results[index].usage.inputTokens, null);
  });
});

test("Yeniden açılış kayıtları korur, profiller karışmaz ve ikinci örnek açılmaz", (context) => {
  const file = tempFile(context);
  let db = openDatabase(file, "demo");
  createOffice(db).updateAgent("genel-mudur", 1, { expertise: "Koordinasyon" });
  assert.throws(() => openDatabase(file, "demo"), /locked/);
  db.close();
  assert.throws(() => openDatabase(file, "gercek"), /birbirinin yerine/);
  db = openDatabase(file, "demo");
  assert.equal(createOffice(db).listAgents().length, 20);
  assert.equal(createOffice(db).getAgent("genel-mudur").version, 2);
  db.close();
});

test("Her rolün kendine özgü, bölümleri tam ve sınırlara uyan bir uzmanlık talimatı vardır", () => {
  const all = [...roles, ...specialists];
  assert.equal(all.length, 28);
  for (const item of all) {
    assert.ok(item.instruction.length > 400 && item.instruction.length <= 4_000 && item.expertise.length <= 200, item.name);
    for (const part of ["Yöntem:\n1. ", "\nÇıktı: ", "\nTeslimden önce kontrol et:\n- ", "\nSınır: "]) assert.ok(item.instruction.includes(part), item.name + part);
  }
  assert.equal(new Set(all.map((item) => item.instruction)).size, 28);
});

test("Eski kurulumda değiştirilmemiş talimatlar uzmanlaşır, kullanıcının yazdığı talimat korunur", (context) => {
  const file = tempFile(context);
  let db = openDatabase(file, "gercek", 9);
  // İlk sürümün kayıtları: tek cümlelik talimat.
  db.exec("DROP TRIGGER agent_versions_no_update");
  for (const role of roles) db.prepare("UPDATE agent_versions SET instruction = ?, expertise = ? WHERE agent_id = ?").run(role.summary, role.legacyExpertise, role.id);
  const [special] = specialists;
  const add = db.prepare("INSERT INTO agent_versions (agent_id, version, name, department_id, expertise, instruction, provider, permissions, created_at, inference) VALUES (?, ?, ?, ?, ?, ?, 'claude', '[\"oku\"]', '2026', ?)");
  db.exec("BEGIN");
  db.prepare("INSERT INTO agents (id, position, current_version, created_at, updated_at) VALUES ('ek', 21, 1, '2026', '2026')").run();
  add.run("ek", 1, special.name, special.departmentId, special.expertise, special.summary, null);
  add.run("seo-uzmani", 2, "Aramacı", "pazarlama", "Arama görünürlüğü", "Benim talimatım.", '{"model":"sonnet","effort":"high"}');
  db.exec("UPDATE agents SET current_version = 2 WHERE id = 'seo-uzmani'; COMMIT");
  db.close();
  db = openDatabase(file, "gercek");
  const office = createOffice(db);
  const writer = office.getAgent("icerik-ureticisi");
  assert.equal(writer.version, 2);
  assert.equal(writer.instruction, playbooks["icerik-ureticisi"].instruction);
  assert.deepEqual(writer.permissions, office.listVersions(writer.id).at(-1).permissions);
  assert.equal(office.listVersions(writer.id).at(-1).instruction, roles.find((item) => item.id === writer.id).summary);
  assert.equal(office.getAgent("ek").instruction, special.instruction);
  const own = office.getAgent("seo-uzmani");
  assert.deepEqual([own.name, own.instruction, own.expertise, own.inference.model], ["Aramacı", "Benim talimatım.", playbooks["seo-uzmani"].expertise, "sonnet"]);
  db.close();
  // İkinci açılış yeni sürüm üretmez.
  db = openDatabase(file, "gercek");
  assert.equal(createOffice(db).getAgent("icerik-ureticisi").version, 2);
  db.close();
});

test("Faz 04 veritabanı kayıtları korunarak yeni şemaya geçer", (context) => {
  const file = tempFile(context);
  let db = openDatabase(file, "demo", 1);
  seedLegacyAgent(db);
  db.exec(`INSERT INTO runs (id, agent_id, agent_version, provider, adapter, model, task, status, started_at)
    VALUES ('eski', 'genel-mudur', 1, 'codex', 'demo', 'demo-1', 'Eski iş', 'completed', '2026-12-25')`);
  db.close();
  db = openDatabase(file, "demo");
  assert.equal(db.prepare("PRAGMA user_version").get().user_version, schemaVersion);
  assert.equal(createRuns(db, createOffice(db)).getRun("genel", "eski").task, "Eski iş");
  assert.equal(createOffice(db).getAgent("genel-mudur").version, 2);
  assert.throws(() => openDatabase(file, "demo", 1));
  db.close();
});
