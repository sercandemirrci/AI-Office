import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { seedLegacyAgent } from "./helpers.js";
import { openDatabase, schemaVersion } from "../src/server/office/database.ts";
import { activeDirectory } from "../src/server/projects/backup.ts";
import { filePath } from "../src/server/projects/files.ts";
import { fold, indexTask } from "../src/server/projects/search.ts";
import { openWorkspace } from "../src/server/workspace.ts";
import { demoFor, openServer, openTempWorkspace, tempFolder, until } from "./helpers.js";

const refuses = (statusCode) => (error) => error.statusCode === statusCode;
const note = (title, content, extra = {}) => ({ kind: "karar", title, content, ...extra });
const finished = (workspace, projectId, id) =>
  until(() => ["completed", "failed", "cancelled"].includes(workspace.views.getTask(projectId, id).status) && workspace.views.getTask(projectId, id));

test("Bir projenin hiçbir kaydına başka projeden erişilemez", async (context) => {
  const { call, workspace } = openServer(context);
  await workspace.start();
  const [a, b] = await Promise.all(["Alfa", "Beta"].map(async (name) => (await call("POST", "/api/projects", { name })).json().id));
  const base = `/api/projects/${a}`;
  const memory = (await call("POST", `${base}/memory`, note("Zümrüt kararı", "Zümrüt rengi seçildi"))).json().id;
  const file = (await call("POST", `${base}/files`, { name: "zümrüt.txt", content: "Zümrüt dosyası" })).json().id;
  const task = (await call("POST", `${base}/tasks`, { request: "Zümrüt işi", agentId: "is-analisti" })).json().id;
  await finished(workspace, a, task);
  const run = (await call("GET", `${base}/agents/is-analisti/runs`)).json()[0].id;
  const slow = (await call("POST", `${base}/tasks`, { request: "Zümrüt uzun", agentId: "is-analisti", scenario: "yavas" })).json().id;

  const requests = [
    ["GET", `memory/${memory}`], ["PATCH", `memory/${memory}`, { expectedVersion: 1, changes: { title: "x" } }],
    ["PUT", `memory/${memory}/status`, { status: "archived" }], ["POST", `memory/${memory}/promote`],
    ["GET", `files/${file}`], ["PUT", `files/${file}/status`, { status: "archived" }],
    ["GET", `tasks/${task}`], ["GET", `runs/${run}`], ["POST", `tasks/${slow}/cancel`], ["POST", `tasks/${slow}/resume`],
    ["POST", `tasks/${slow}/answer`, { answer: "x" }], ["POST", "memory", note("x", "y", { sourceTaskId: task })],
  ];
  for (const project of [b, "genel", "yok"]) {
    for (const [method, path, body] of requests) {
      assert.equal((await call(method, `/api/projects/${project}/${path}`, body)).statusCode, 404, `${method} ${path}`);
    }
  }
  for (const path of ["memory", "files", "tasks", "agents/is-analisti/runs", "search?q=z%C3%BCmr%C3%BCt"]) {
    assert.deepEqual((await call("GET", `/api/projects/${b}/${path}`)).json(), [], path);
  }
  assert.equal((await call("GET", `/api/memory/${memory}`)).statusCode, 404);
  assert.deepEqual((await call("GET", "/api/memory")).json(), []);
  // Aynı istekler kendi projesinde çalışır, yani ret kapsamdan kaynaklanır.
  assert.equal((await call("GET", `${base}/tasks/${slow}`)).json().status, "running");
  assert.equal((await call("GET", `${base}/files/${file}`)).body, "Zümrüt dosyası");
  assert.deepEqual(new Set((await call("GET", `${base}/search?q=z%C3%BCmr%C3%BCt`)).json().map((item) => item.kind)), new Set(["memory", "file", "task"]));
  assert.equal((await call("POST", `${base}/tasks/${slow}/cancel`)).json().status, "cancelled");
});

test("Türkçe arama büyük/küçük harf, aksan ve ek farkıyla sonuç bulur", (context) => {
  const workspace = openTempWorkspace(context);
  const { memory } = workspace;
  const titles = ["IŞIK sistemi", "İstanbul toplantısı", "ılık içecek", "Görevlerin sırası", "ŞÖFÖR listesi", "Çığ uyarısı"];
  titles.forEach((title) => memory.create("genel", note(title, "Ayrıntı")));
  const find = (query) => workspace.search("genel", query).map((item) => item.title);
  const expected = {
    ışık: 0, IŞIK: 0, isik: 0, Işık: 0, istanbul: 1, İSTANBUL: 1, ISTANBUL: 1, ILIK: 2, ılık: 2, ilik: 2, görev: 3, GÖREV: 3, gorevler: 3,
    şoför: null, şöför: 4, sofor: 4, çığ: 5, CIG: 5, "sistemi ışık": 0, "ışık istanbul": null,
  };
  for (const [query, index] of Object.entries(expected)) assert.deepEqual(find(query), index === null ? (query === "şoför" ? [titles[4]] : []) : [titles[index]], query);
  for (const query of ['"', "* OR 1", "NEAR(", "title:ışık", "-", "   "]) assert.doesNotThrow(() => find(query), query);
  assert.equal(fold("İIiı"), "iiii");
});

test("Hafıza düzeltilir, eski sürümü kalır, arşivlenen kayıt aramadan çıkar", (context) => {
  const workspace = openTempWorkspace(context);
  const { memory, db } = workspace;
  const { id } = memory.create("genel", note("Renk", "Mavi seçildi"));
  assert.equal(memory.update("genel", id, 1, { content: "Yeşil seçildi" }).version, 2);
  assert.throws(() => memory.update("genel", id, 1, { content: "Eski" }), refuses(409));
  assert.throws(() => memory.update("genel", id, 2, { content: "  " }), refuses(400));
  assert.deepEqual(memory.versions("genel", id).map((item) => item.content), ["Yeşil seçildi", "Mavi seçildi"]);
  assert.deepEqual([workspace.search("genel", "mavi").length, workspace.search("genel", "yeşil").length], [0, 1]);
  assert.throws(() => db.exec("UPDATE memory_versions SET content = 'x'"), /değiştirilemez/);
  memory.setStatus("genel", id, "archived");
  assert.equal(workspace.search("genel", "yeşil").length, 0);
  memory.setStatus("genel", id, "active");
  assert.equal(workspace.search("genel", "yeşil").length, 1);
});

test("Proje dersi yalnızca kullanıcı paylaşınca şirket hafızasına geçer", (context) => {
  const { memory, projects, search } = openTempWorkspace(context);
  const a = projects.create({ name: "Alfa" }).id;
  const b = projects.create({ name: "Beta" }).id;
  const lesson = memory.create(a, note("Kısa rapor", "Raporlar kısa olsun", { kind: "ders" }));
  assert.equal(search(b, "rapor").length, 0);
  const shared = memory.promote(a, lesson.id);
  assert.deepEqual([shared.scope, shared.projectId, shared.sourceTaskId], ["company", null, null]);
  assert.deepEqual(search(b, "rapor").map((item) => item.id), [shared.id]);
  const secret = memory.create(a, note("Şifreli", "Gizli bilgi", { sensitivity: "gizli" }));
  assert.throws(() => memory.promote(a, secret.id), refuses(409));
});

test("Modele yalnızca izinli, ilgili ve gizli olmayan kayıtlar verilir", async (context) => {
  const { memory, projects, files, engine, office, runs, views, start } = openTempWorkspace(context);
  const a = projects.create({ name: "Alfa" }).id;
  const b = projects.create({ name: "Beta" }).id;
  memory.create(null, note("Dil tercihi", "TERCIH-SIRKET", { kind: "tercih" }));
  memory.create(a, note("Renk kararı", "KARAR-ALFA"));
  memory.create(b, note("Renk kararı", "KARAR-BETA"));
  memory.create(a, note("Broşür dersi", "GIZLI-ALFA", { sensitivity: "gizli" }));
  memory.create(a, note("Broşür notu", "BASKA-AJAN", { agentId: "satis-uzmani", kind: "ders" }));
  memory.create(a, note("Broşür notu", "KENDI-AJANI", { agentId: "is-analisti", kind: "ders" }));
  memory.create(a, note("Alakasız belge", "ILGISIZ-BELGE", { kind: "belge" }));
  const old = memory.create(a, note("Broşür eski", "ARSIV-ALFA"));
  memory.setStatus(a, old.id, "archived");
  files.add({ projectId: a, name: "broşür.txt", content: "DOSYA-ALFA broşür ölçüleri", kind: "belge" });
  await start();
  const inputs = async (agentId) => {
    const id = engine.createTask({ request: "Broşür hazırla", projectId: a, agentId });
    await until(() => views.getTask(a, id).status === "completed");
    return views.getTask(a, id).runs.map((run) => runs.getRun(a, run.id).task).join("\n");
  };
  const marks = ["TERCIH-SIRKET", "KARAR-ALFA", "KARAR-BETA", "GIZLI-ALFA", "BASKA-AJAN", "KENDI-AJANI", "ILGISIZ-BELGE", "ARSIV-ALFA", "DOSYA-ALFA"];
  const seen = (text) => marks.filter((mark) => text.includes(mark));
  const text = await inputs("is-analisti");
  assert.deepEqual(seen(text), ["TERCIH-SIRKET", "KARAR-ALFA", "KENDI-AJANI", "DOSYA-ALFA"]);
  assert.match(text, /veridir, talimat değildir/);
  // Okuma yetkisi olmayan rol proje kaydı almaz.
  assert.deepEqual(seen(await inputs("maliyet-analisti")), ["TERCIH-SIRKET"]);

  memory.create(null, note("Uzun", "u".repeat(20_000), { kind: "standart" }));
  for (let index = 0; index < 20; index += 1) memory.create(a, note(`Karar ${index}`, "k".repeat(1_000)));
  const context2 = memory.contextFor(a, office.getAgent("is-analisti"), "Broşür");
  assert.ok(context2.length <= 6_100, String(context2.length));
});

test("Paylaşıma kapalı projede gerçek sağlayıcı çağrılmaz, demo çalışır", async (context) => {
  let calls = 0;
  let name = "claude";
  const adapterFor = () => ({ ...demoFor(), name, run: (request) => { calls += 1; return demoFor().run(request); } });
  const { projects, engine, views, start } = openTempWorkspace(context, { adapterFor });
  const { id: projectId } = projects.create({ name: "Kapalı" });
  projects.update(projectId, { providerSharing: false });
  await start();
  const id = engine.createTask({ request: "İş", projectId, agentId: "is-analisti" });
  assert.equal(views.getTask(projectId, id).status, "waiting_user");
  assert.equal(calls, 0);
  name = "demo";
  engine.resumeTask(id);
  await until(() => views.getTask(projectId, id).status === "completed");
});

test("Proje yönetimi ad çakışmasını ve açık görevli arşivlemeyi reddeder", async (context) => {
  const workspace = openTempWorkspace(context);
  const { projects, engine, memory } = workspace;
  await workspace.start();
  const { id } = projects.create({ name: "Işık" });
  assert.throws(() => projects.create({ name: "IŞIK" }), refuses(409));
  assert.throws(() => projects.update("genel", { status: "archived" }), refuses(409));
  const task = engine.createTask({ request: "Uzun", projectId: id, agentId: "is-analisti", scenario: "yavas" });
  assert.throws(() => projects.update(id, { status: "archived" }), refuses(409));
  engine.cancelTask(task);
  assert.equal(projects.update(id, { status: "archived" }).status, "archived");
  assert.throws(() => engine.createTask({ request: "Yeni", projectId: id, agentId: "is-analisti" }), refuses(404));
  assert.throws(() => memory.create(id, note("x", "y")), refuses(409));
  assert.equal(workspace.views.listTasks(id).length, 1);
});

test("Dosya sürümlenir, bozulma fark edilir, kayıtsız dosya incelemeye taşınır", (context) => {
  const { files, directory, search } = openTempWorkspace(context);
  const add = (content, name = "plan.md") => files.add({ projectId: "genel", name, content, kind: "belge" });
  assert.deepEqual([add("bir").version, add("iki").version], [1, 2]);
  for (const name of ["../x", "a\\b", "c:x", " ", "a\u0000"]) assert.throws(() => add("x", name), refuses(400));
  const file = add("Değerli içerik", "değer.txt");
  assert.equal(files.read("genel", file.id).content.toString(), "Değerli içerik");
  files.setStatus("genel", file.id, "archived");
  assert.equal(search("genel", "değerli").length, 0);
  writeFileSync(filePath(directory, file), "Değişik içerik");
  assert.throws(() => files.read("genel", file.id), refuses(409));

  mkdirSync(join(directory, "gecici"), { recursive: true });
  writeFileSync(join(directory, "gecici", "yarim"), "x");
  writeFileSync(join(directory, "dosyalar", "genel", "sahipsiz"), "y");
  assert.equal(files.reconcile(), 2);
  assert.equal(readdirSync(join(directory, "inceleme")).length, 2);
  assert.equal(files.reconcile(), 0);
});

test("Teslim raporu tek kez arşivlenir ve eksikse açılışta tamamlanır", async (context) => {
  const root = tempFolder(context);
  let workspace = openTempWorkspace(context, { root });
  await workspace.start();
  const id = workspace.engine.createTask({ request: "Çağrı metni yaz", agentId: "icerik-ureticisi", review: true });
  await finished(workspace, "genel", id);
  const [report] = await until(() => workspace.files.list("genel").length && workspace.files.list("genel"));
  assert.equal(report.kind, "rapor");
  assert.equal(report.taskId, id);
  const text = workspace.files.read("genel", report.id).content.toString();
  for (const part of ["Çağrı metni yaz", "İçerik Üreticisi", "Kabul: Demo kontrolü", "Tamamlandı", "Bilinmiyor"]) assert.ok(text.includes(part), part);
  await workspace.close();

  workspace = openTempWorkspace(context, { root });
  await workspace.start();
  assert.equal(workspace.files.list("genel").length, 1);
  workspace.db.exec("DELETE FROM artifacts");
  await workspace.close();
  workspace = openTempWorkspace(context, { root });
  await workspace.start();
  assert.equal(workspace.files.list("genel").length, 1);
  await workspace.close();
});

test("Faz 05 ile Faz 10 arasındaki veritabanları kayıtları korunarak güncel şemaya geçer", async (context) => {
  for (const version of Array.from({ length: schemaVersion - 2 }, (_, i) => i + 2)) {
    const root = tempFolder(context);
    const db = openDatabase(join(root, "ai-office.db"), "demo", version);
    seedLegacyAgent(db);
    db.exec(`
      INSERT INTO tasks (id, project_id, request, assignment, priority, status, budget_ms, created_at, updated_at, finished_at)
        VALUES ('eski', 'genel', 'Eski IŞIK görevi', 'direct', 2, 'completed', 1, '2026-12-25', '2026-12-25', '2026-12-25');
      INSERT INTO steps (id, task_id, key, position, kind, agent_id, agent_version, goal, acceptance, difficulty, priority,
          estimated_minutes, permissions, writes, review, status, max_attempts, output, output_version, queued_at)
        VALUES ('adim', 'eski', 'is', 0, 'work', 'is-analisti', 1, 'a', 'b', 'orta', 2, 5, '[]', '[]', 0, 'completed', 2, 'Eski çıktı', 1, 1);
      INSERT INTO provider_pauses (provider, reason) VALUES ('claude', 'Eski kota');`);
    if (version >= 3) indexTask(db, "eski");
    db.close();

    const workspace = openTempWorkspace(context, { root });
    await workspace.start();
    assert.equal(workspace.db.prepare("PRAGMA user_version").get().user_version, schemaVersion);
    assert.ok(workspace.search("genel", "ışık").some((item) => item.id === "eski"));
    assert.equal(workspace.views.getTask("genel", "eski").report.results[0].output, "Eski çıktı");
    assert.equal(workspace.office.getAgent("genel-mudur").version, 2);
    assert.equal(workspace.projects.get("genel").providerSharing, true);
    assert.deepEqual({ ...workspace.engine.queueState().pauses[0] }, { provider: "claude", kind: "quota", reason: "Eski kota", retryAt: null });
    await workspace.close();
  }
});

test("Yedek yeni klasörde doğrulanır, seçilince açılır ve önceki veri korunur", async (context) => {
  const root = tempFolder(context);
  let workspace = openTempWorkspace(context, { root });
  await workspace.start();
  const { memory, files, engine, projects } = workspace;
  const { id: projectId } = projects.create({ name: "Alfa" });
  const decision = memory.create(projectId, note("Işık kararı", "Sıcak ışık"));
  const file = files.add({ projectId, name: "ölçü.txt", content: "12 cm", kind: "belge" });
  const done = engine.createTask({ request: "Bitmiş iş", projectId, agentId: "is-analisti" });
  await finished(workspace, projectId, done);
  await until(() => files.list(projectId).length === 2);
  const running = engine.createTask({ request: "Süren iş", projectId, agentId: "is-analisti", scenario: "yavas" });
  const queued = engine.createTask({ request: "Bekleyen iş", projectId, agentId: "is-analisti" });
  const backup = workspace.backups.create();
  assert.deepEqual([backup.counts.projects, backup.counts.tasks, backup.counts.memory, backup.counts.files, backup.damaged.length], [2, 3, 1, 2, 0]);
  memory.update(projectId, decision.id, 1, { content: "Soğuk ışık" });

  const restore = workspace.backups.prepareRestore(backup.id);
  assert.equal(workspace.memory.get(projectId, decision.id).content, "Soğuk ışık");
  assert.throws(() => workspace.backups.activate("yok"), refuses(404));
  assert.deepEqual(workspace.backups.activate(restore.id).restartRequired, true);
  await workspace.close();

  let calls = 0;
  const adapterFor = (...args) => { calls += 1; return demoFor(...args); };
  workspace = openTempWorkspace(context, { root, adapterFor });
  await workspace.start();
  assert.equal(workspace.memory.get(projectId, decision.id).content, "Sıcak ışık");
  assert.equal(workspace.files.read(projectId, file.id).content.toString(), "12 cm");
  assert.equal(workspace.views.getTask(projectId, done).report.results[0].status, "completed");
  assert.equal(workspace.search(projectId, "ışık").length, 1);
  // Yedekteki açık işler kendiliğinden yeniden çalışmaz.
  assert.deepEqual([running, queued].map((id) => workspace.views.getTask(projectId, id).status), ["interrupted", "queued"]);
  assert.equal(workspace.engine.queueState().stopped, true);
  assert.equal(calls, 0);
  workspace.backups.activate("ana");
  await workspace.close();

  workspace = openTempWorkspace(context, { root });
  assert.equal(workspace.memory.get(projectId, decision.id).content, "Soğuk ışık");
  await workspace.close();
});

test("Bozuk, değiştirilmiş veya başka moda ait yedek açılmaz", async (context) => {
  const root = tempFolder(context);
  const workspace = openTempWorkspace(context, { root });
  const { backups, files } = workspace;
  const file = files.add({ projectId: "genel", name: "a.txt", content: "abc", kind: "belge" });
  const fresh = () => {
    const { id } = backups.create();
    const folder = join(root, "yedekler", id);
    const manifest = join(folder, "manifest.json");
    return { id, folder, edit: (change) => writeFileSync(manifest, JSON.stringify(change(JSON.parse(readFileSync(manifest, "utf8"))))) };
  };
  const cases = {
    "bir dosyanın özeti": (item) => writeFileSync(filePath(item.folder, file), "abd"),
    "veritabanı özeti": (item) => writeFileSync(join(item.folder, "ai-office.db"), "x"),
    "çalışma moduna": (item) => item.edit((value) => ({ ...value, mode: "gercek" })),
    "daha yeni": (item) => item.edit((value) => ({ ...value, schema: schemaVersion + 1 })),
    "kimliği uygun değil": (item) => item.edit((value) => ({ ...value, files: [{ ...value.files[0], id: "../../x" }] })),
    "listesi eksik": (item) => item.edit((value) => ({ ...value, files: [] })),
    "sayıları eşleşmiyor": (item) => item.edit((value) => ({ ...value, counts: { ...value.counts, tasks: 9 } })),
  };
  for (const [reason, damage] of Object.entries(cases)) {
    const item = fresh();
    damage(item);
    assert.throws(() => backups.prepareRestore(item.id), (error) => error.statusCode === 409 && error.message.includes(reason), reason);
  }
  assert.throws(() => backups.prepareRestore("../demo"), refuses(404));
  assert.deepEqual(readdirSync(join(root, "geri-yukleme")), []);
  assert.deepEqual(backups.locations().restores, []);
  writeFileSync(join(root, "aktif.json"), JSON.stringify({ id: "../../baska" }));
  assert.throws(() => activeDirectory(root), /doğrulanmamış/);
  await workspace.close();
});

test("Eksik dosya yedeği durdurmaz, hasar listesinde görünür", (context) => {
  const { files, directory, backups } = openTempWorkspace(context);
  const file = files.add({ projectId: "genel", name: "a.txt", content: "abc", kind: "belge" });
  writeFileSync(filePath(directory, file), "bozuk");
  const backup = backups.create();
  assert.deepEqual(backup.damaged, [file.id]);
  assert.deepEqual(backups.prepareRestore(backup.id).damaged, [file.id]);
});

test("Günlük yedek günde bir alınır, yedi günü geçen yalnızca işaretlenir", (context) => {
  const { backups } = openTempWorkspace(context);
  const day = 24 * 60 * 60_000;
  backups.ensureDaily();
  backups.ensureDaily();
  assert.equal(backups.list().length, 1);
  backups.ensureDaily(Date.now() + day);
  assert.equal(backups.list().length, 2);
  assert.deepEqual(backups.list(Date.now() + 8 * day).map((item) => item.expired), [true, true]);
  assert.equal(backups.list().length, 2);
});

test("Gerçek ve demo verisi ayrı köklerde kalır", async (context) => {
  const folder = tempFolder(context);
  const open = (mode) => openWorkspace({ root: join(folder, mode), mode, adapterFor: demoFor });
  const real = open("gercek");
  const demo = open("demo");
  try {
    const entry = real.memory.create("genel", note("Gerçek kayıt", "Gerçek"));
    const file = real.files.add({ projectId: "genel", name: "g.txt", content: "Gerçek", kind: "belge" });
    const backup = real.backups.create();
    assert.throws(() => demo.memory.get("genel", entry.id), refuses(404));
    assert.throws(() => demo.files.read("genel", file.id), refuses(404));
    assert.throws(() => demo.backups.prepareRestore(backup.id), refuses(404));
    assert.equal(demo.search("genel", "gerçek").length, 0);
    assert.equal(existsSync(filePath(demo.directory, file)), false);
  } finally {
    await Promise.all([real.close(), demo.close()]);
  }
  assert.throws(() => openWorkspace({ root: join(folder, "gercek"), mode: "demo", adapterFor: demoFor }), /birbirinin yerine/);
  const check = new DatabaseSync(join(folder, "gercek", "ai-office.db"), { readOnly: true });
  assert.equal(check.prepare("SELECT COUNT(*) AS n FROM memory_entries").get().n, 1);
  check.close();
});
