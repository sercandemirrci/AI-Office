import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { openDatabase } from "../src/server/office/database.ts";
import { createChildEnv } from "../src/server/providers/policy.ts";
import { runClient } from "../src/server/providers/process.ts";
import { createTestEngine, openTemp, tempFile, until } from "./helpers.js";

const refuses = (statusCode) => (error) => error.statusCode === statusCode;
const ok = (data = { ozet: "Hazır" }, extra = {}) => ({
  status: "completed", data, detail: null, usage: null, durationMs: 0, retryable: false, closed: true, ...extra,
});
const bad = (status, extra = {}) => ok(null, { status, detail: "Sahte hata", ...extra });
const step = (id, rol, extra = {}) => ({
  id, rol, amac: `${id} işi`, kabul: "Hazır", zorluk: "kolay", oncelik: 2, bagimliliklar: [], sure_dk: 1,
  yetkiler: [], yazma_alani: [], inceleme: false, ...extra,
});
const tick = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

// Her çağrı elle sonuçlandırılana kadar açık kalır. Böylece örtüşme kesin olarak gözlenir.
function manual() {
  const calls = [];
  const peak = { claude: 0, codex: 0 };
  const open = { claude: 0, codex: 0 };
  const adapter = {
    name: "demo", model: "sahte",
    run: (request) => new Promise((resolve) => {
      open[request.provider] += 1;
      peak[request.provider] = Math.max(peak[request.provider], open[request.provider]);
      calls.push({
        request,
        finish: (result) => {
          open[request.provider] -= 1;
          resolve(result);
        },
      });
    }),
  };
  const next = (index) => until(() => calls[index], `${index}. çağrı`);
  return { adapterFor: () => adapter, calls, peak, next };
}

function scripted(answer) {
  const calls = [];
  const adapter = { name: "demo", model: "sahte", run: async (request) => { calls.push(request); return answer(request, calls.length); } };
  return { adapterFor: () => adapter, calls };
}

async function setup(context, options) {
  const db = openTemp(context);
  const tools = createTestEngine(context, db, options);
  await tools.engine.start();
  const status = (id, expected) => until(() => tools.view(id).status === expected && tools.view(id), `durum ${expected}, şimdi ${tools.view(id).status}`);
  return { db, ...tools, status };
}

test("Yerel araç görev metnini işler ve yetkisiz ajan çalıştıramaz", async context => {
  const fake = scripted(() => ok({ ozet: "Ara sonuç", arac: 'String(girdi.includes("Hesapla") && typeof process === "undefined" && typeof fetch === "undefined" && 6 * 7)' }));
  const { engine, status } = await setup(context, fake);
  const completed = await status(engine.createTask({ request: "Hesapla", agentId: "frontend-developer" }), "completed");
  assert.equal(completed.steps[0].output, "42");
  const denied = await status(engine.createTask({ request: "Hesapla", agentId: "is-analisti" }), "failed");
  assert.match(denied.steps[0].detail, /yetkisi yok/);
});

test("Kalite kontrolü uzun HTML taslağının kapanışını da görür", async (context) => {
  const html = "<html><style>" + "a{}".repeat(3000) + "</style><body>Son bölüm</body></html>";
  const fake = scripted((req) => req.output === "review"
    ? ok({ karar: req.task.includes(html) ? "kabul" : "ret", gerekce: "Tam belge kontrolü" })
    : ok({ ozet: html }));
  const { engine, status } = await setup(context, fake);
  await status(engine.createTask({ request: "Site", agentId: "frontend-developer", review: true }), "completed");
  assert.equal(fake.calls.length, 2);
});

test("Doğrudan işte planlayıcı çağrılmaz, tek adımlı iş tek uzmanla yürür", async (context) => {
  const fake = scripted((request) => ok(request.output === "plan" ? { soru: null, adimlar: [step("is", "is-analisti")] } : undefined));
  const { engine, status } = await setup(context, fake);
  await status(engine.createTask({ request: "Doğrudan", agentId: "is-analisti" }), "completed");
  assert.deepEqual(fake.calls.map((call) => call.output), ["report"]);
  const task = await status(engine.createTask({ request: "Otomatik" }), "completed");
  assert.deepEqual(fake.calls.slice(1).map((call) => [call.output, call.role]), [["plan", "Genel Müdür"], ["report", "İş Analisti"]]);
  assert.deepEqual(task.report.results.map((item) => [item.role, item.output]), [["İş Analisti", "Hazır"]]);
  assert.match(fake.calls[1].instruction, /rakip-analisti/);
  // Genel Müdür seçilerek açılan görev de dağıtılır, onunla görüşme doğrudan ona gider.
  const named = await status(engine.createTask({ request: "Tanıtım sayfası", agentId: "genel-mudur" }), "completed");
  assert.equal(named.assignment, "auto");
  assert.deepEqual(fake.calls.slice(3).map((call) => [call.output, call.role]), [["plan", "Genel Müdür"], ["report", "İş Analisti"]]);
  await status(engine.createTask({ request: "Merhaba", agentId: "genel-mudur", kind: "chat" }), "completed");
  assert.deepEqual(fake.calls.slice(5).map((call) => [call.output, call.role]), [["report", "Genel Müdür"]]);
  // Ajanların dosya, komut ve internet erişimi yoktur. Bunu bilmezlerse yapılmamış işi yapılmış gibi yazabilirler.
  assert.ok(fake.calls.every((call) => call.instruction.includes("internete erişimin yok")));
  assert.match(fake.calls[1].instruction, /adımın yetkilerine test ekle/);
});

test("Döngülü veya yetkisiz plan çalıştırılmaz", async (context) => {
  const plans = [
    [step("a", "is-analisti", { bagimliliklar: ["b"] }), step("b", "is-analisti", { bagimliliklar: ["a"] })],
    [step("a", "is-analisti", { yetkiler: ["dal"] })],
  ];
  const fake = scripted((_request, count) => ok({ soru: null, adimlar: plans[count - 1] }));
  const { engine, status } = await setup(context, fake);
  assert.match((await status(engine.createTask({ request: "Döngü" }), "failed")).report.openItems[0], /döngü/);
  assert.match((await status(engine.createTask({ request: "Yetki" }), "failed")).report.openItems[0], /yetki/);
  assert.equal(fake.calls.length, 2);
});

test("Sağlayıcı başına tek deneme çalışır, iki sağlayıcının bağımsız işleri örtüşür", async (context) => {
  const fake = manual();
  const { engine, status } = await setup(context, fake);
  const ids = ["is-analisti", "qa-engineer", "satis-uzmani", "seo-uzmani"].map((agentId) => engine.createTask({ request: "İş", agentId }));
  await fake.next(1);
  await tick();
  assert.deepEqual(fake.calls.map((call) => call.request.provider).sort(), ["claude", "codex"]);
  assert.equal(engine.queueState().slots.length, 2);
  for (let index = 0; index < 4; index += 1) (await fake.next(index)).finish(ok());
  await Promise.all(ids.map((id) => status(id, "completed")));
  assert.deepEqual(fake.peak, { claude: 1, codex: 1 });
});

test("Çakışan yazma alanının tek sahibi olur, kontrol bitene kadar kilit bırakılmaz", async (context) => {
  const fake = manual();
  const { engine, office, status, db } = await setup(context, fake);
  office.updateAgent("frontend-developer", 1, { provider: "claude" });
  const locks = () => db.prepare("SELECT path FROM file_locks ORDER BY path").all().map((item) => item.path);
  const first = engine.createTask({ request: "A", agentId: "backend-developer", writes: ["src\\Server"], review: true });
  const second = engine.createTask({ request: "B", agentId: "frontend-developer", writes: ["src/server/app.ts"] });
  const work = await fake.next(0);
  await tick();
  assert.equal(fake.calls.length, 1);
  work.finish(ok());
  const review = await fake.next(1);
  assert.equal(review.request.output, "review");
  await tick();
  assert.equal(fake.calls.length, 2);
  assert.deepEqual(locks(), ["src/server"]);
  review.finish(ok({ karar: "kabul", gerekce: "Uygun" }));
  (await fake.next(2)).finish(ok());
  await Promise.all([status(first, "completed"), status(second, "completed")]);
  assert.deepEqual(locks(), []);
});

test("Çakışmayan yazma alanları paralel yürür", async (context) => {
  const fake = manual();
  const { engine, office } = await setup(context, fake);
  office.updateAgent("frontend-developer", 1, { provider: "claude" });
  engine.createTask({ request: "A", agentId: "backend-developer", writes: ["src/server"] });
  engine.createTask({ request: "B", agentId: "frontend-developer", writes: ["src/web"] });
  await fake.next(1);
  fake.calls.forEach((call) => call.finish(ok()));
});

test("Devir yalnızca kabul edilmiş çıktıyı taşır, hata bağımlı adımı engeller", async (context) => {
  const adimlar = [
    step("a", "is-analisti"), step("b", "yazilim-mimari", { bagimliliklar: ["a"] }),
    step("c", "qa-engineer"), step("d", "satis-uzmani", { bagimliliklar: ["c"] }), step("e", "satis-uzmani", { bagimliliklar: ["d"] }),
  ];
  let broken = true;
  const fake = scripted((request) => {
    if (request.output === "plan") return ok({ soru: null, adimlar });
    if (request.task.includes("c işi") && broken) return bad("failed");
    return ok({ ozet: `${request.role} çıktısı` });
  });
  const { engine, status } = await setup(context, fake);
  const id = engine.createTask({ request: "Beş adım" });
  let task = await status(id, "failed");
  const statuses = () => Object.fromEntries(task.steps.slice(1).map((item) => [item.key, item.status]));
  assert.deepEqual(statuses(), { a: "completed", b: "completed", c: "failed", d: "blocked", e: "blocked" });
  assert.match(fake.calls.find((call) => call.task.includes("b işi")).task, /\[a, sürüm 1\]\nİş Analisti çıktısı/);
  assert.equal(task.report.openItems.length, 3);

  broken = false;
  const before = fake.calls.length;
  engine.resumeTask(id);
  task = await status(id, "completed");
  assert.deepEqual(new Set(Object.values(statuses())), new Set(["completed"]));
  assert.equal(fake.calls.length - before, 3);
});

test("Kalite kontrolünü başka ajan yapar, düzeltme bir kezle sınırlıdır", async (context) => {
  const reject = { karar: "ret", gerekce: "Kaynak eksik" };
  const fake = scripted((request) => ok(request.output === "review" ? reject : undefined));
  const { engine, status } = await setup(context, fake);
  const task = await status(engine.createTask({ request: "Test et", agentId: "qa-engineer", review: true }), "failed");
  assert.deepEqual(fake.calls.map((call) => call.role), ["QA Engineer", "Code Reviewer", "QA Engineer", "Code Reviewer"]);
  assert.match(fake.calls[2].task, /Kaynak eksik/);
  assert.equal(task.report.results[0].output, null);
  assert.equal(task.report.results[0].verification, "Ret: Kaynak eksik");
});

test("Geçici hata bir kez yinelenir, kalıcı hata ve süre aşımı yinelenmez", async (context) => {
  const answers = { gecici: () => bad("failed", { retryable: true }), kalici: () => bad("failed"), sure: () => bad("timed_out") };
  const fake = scripted((request) => answers[request.task.match(/İstek:\n(\S+)/)[1]]());
  const { engine, status } = await setup(context, fake);
  const attempts = {};
  for (const request of Object.keys(answers)) {
    attempts[request] = (await status(engine.createTask({ request, agentId: "is-analisti" }), "failed")).steps[0].attempts;
  }
  assert.deepEqual(attempts, { gecici: 2, kalici: 1, sure: 1 });
});

test("Deneme ve toplam görev süresi sınırlanır", async (context) => {
  const adimlar = [step("a", "is-analisti"), step("b", "is-analisti", { bagimliliklar: ["a"] })];
  const fake = scripted(async (request) => {
    if (request.output === "plan") return ok({ soru: null, adimlar });
    await tick(120);
    return ok();
  });
  const { engine, status } = await setup(context, { ...fake, limits: { taskMs: 100, attemptMs: 80 } });
  const task = await status(engine.createTask({ request: "Uzun" }), "failed");
  assert.equal(fake.calls.length, 2);
  assert.ok(fake.calls.every((call) => call.timeoutMs <= 80));
  assert.match(task.steps[2].detail, /toplam süre/);
});

test("Kota sağlayıcıyı duraklatır, deneme hakkını harcamaz ve yalnızca kullanıcı devam ettirir", async (context) => {
  let limited = true;
  const fake = scripted((request) => (limited && request.provider === "claude" ? bad("waiting_quota") : ok()));
  const { engine, status, view } = await setup(context, fake);
  const first = engine.createTask({ request: "A", agentId: "is-analisti" });
  const second = engine.createTask({ request: "B", agentId: "satis-uzmani" });
  assert.equal((await status(first, "waiting_quota")).steps[0].attempts, 0);
  await status(engine.createTask({ request: "C", agentId: "qa-engineer" }), "completed");
  await tick();
  assert.equal(fake.calls.filter((call) => call.provider === "claude").length, 1);
  assert.equal(view(second).status, "queued");
  assert.equal(engine.queueState().pauses[0].provider, "claude");
  limited = false;
  assert.throws(() => engine.resumeTask(first), refuses(409));
  engine.resumeTask(first, { quotaChecked: true });
  await Promise.all([status(first, "completed"), status(second, "completed")]);
});

test("İptalden sonra gelen sonuç görevi değiştirmez, slot kapanışa kadar tutulur", async (context) => {
  const fake = manual();
  const { engine, status, view } = await setup(context, fake);
  const id = engine.createTask({ request: "A", agentId: "backend-developer" });
  const next = engine.createTask({ request: "B", agentId: "backend-developer" });
  const call = await fake.next(0);
  engine.cancelTask(id);
  assert.equal(call.request.signal.aborted, true);
  await tick();
  assert.equal(engine.queueState().slots[0].closing, true);
  assert.equal(fake.calls.length, 1);
  call.request.onEvent({ type: "message", text: "Geç olay" });
  call.finish(ok({ ozet: "Geç sonuç" }));
  (await fake.next(1)).finish(ok());
  await status(next, "completed");
  assert.equal(view(id).status, "cancelled");
  assert.equal(view(id).steps[0].output, null);
  assert.equal(view(id).runs[0].summary, null);
  assert.throws(() => engine.resumeTask(id), refuses(409));
});

test("Kapanışı doğrulanamayan süreç sağlayıcıyı ve dosya kilidini tutar", async (context) => {
  const fake = scripted(() => bad("timed_out", { closed: false }));
  const { engine, status, db } = await setup(context, fake);
  await status(engine.createTask({ request: "A", agentId: "backend-developer" }), "failed");
  engine.createTask({ request: "B", agentId: "backend-developer" });
  await tick();
  assert.equal(fake.calls.length, 1);
  assert.equal(engine.queueState().slots.length, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM file_locks").get().n, 1);
});

test("Acil durdurma gerçek süreç ağacını kapatır ve kalıcıdır", async (context) => {
  let pids = [];
  const script = `const c = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    console.log(process.pid + "," + c.pid); setInterval(() => {}, 1000);`;
  const adapter = {
    name: "demo", model: "sahte",
    run: async (request) => {
      const result = await runClient(process.execPath, ["-e", script], {
        cwd: process.cwd(), env: createChildEnv(process.env), timeoutMs: request.timeoutMs, signal: request.signal,
        onSpawn: request.onProcess, onOutput: (text) => { pids = text.trim().split(",").map(Number); },
      });
      return bad(result.status, { closed: result.closed });
    },
  };
  const { engine, status, view, db } = await setup(context, { adapterFor: () => adapter });
  const id = engine.createTask({ request: "A", agentId: "is-analisti" });
  await until(() => pids.length === 2);
  engine.emergencyStop();
  await until(() => engine.queueState().slots.length === 0, "slot bırakılması");
  for (const pid of pids) assert.throws(() => process.kill(pid, 0));
  assert.equal(view(id).status, "interrupted");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM settings WHERE key = 'emergency_stop'").get().n, 1);
  engine.resumeTask(id);
  await tick();
  assert.equal(view(id).status, "queued");
  engine.cancelTask(id);
  await status(id, "cancelled");
});

test("Bekleyen görevdeki ajan değişince kullanıcı onayı beklenir", async (context) => {
  const fake = manual();
  const { engine, office, status } = await setup(context, fake);
  engine.createTask({ request: "A", agentId: "satis-uzmani" });
  const first = await fake.next(0);
  const changed = engine.createTask({ request: "B", agentId: "is-analisti" });
  const renamed = engine.createTask({ request: "C", agentId: "yazilim-mimari" });
  const disabled = engine.createTask({ request: "D", agentId: "code-reviewer" });
  office.updateAgent("is-analisti", 1, { instruction: "Yeni talimat" });
  office.updateAgent("yazilim-mimari", 1, { expertise: "Mimari" });
  office.setAgentStatus("code-reviewer", "disabled");
  first.finish(ok());
  (await fake.next(1)).finish(ok());
  await Promise.all([status(changed, "waiting_user"), status(renamed, "completed"), status(disabled, "waiting_user")]);
  assert.throws(() => engine.resumeTask(disabled), refuses(409));
  engine.resumeTask(changed);
  const retried = await fake.next(2);
  assert.match(retried.request.instruction, /Yeni talimat/);
  retried.finish(ok());
  await status(changed, "completed");
});

test("Öncelik ve bekleme süresi sırayı belirler, aynı istek anahtarı tek görev açar", async (context) => {
  const order = async (agingMs) => {
    const fake = manual();
    const { engine } = await setup(context, { ...fake, limits: { agingMs } });
    engine.createTask({ request: "ilk", agentId: "is-analisti" });
    await fake.next(0);
    engine.createTask({ request: "dusuk", agentId: "is-analisti", priority: 3 });
    await tick(60);
    const id = engine.createTask({ request: "yuksek", agentId: "is-analisti", priority: 1, requestKey: "k1" });
    assert.equal(engine.createTask({ request: "yuksek", agentId: "is-analisti", priority: 1, requestKey: "k1" }), id);
    for (let index = 0; index < 3; index += 1) (await fake.next(index)).finish(ok());
    await until(() => engine.queueState().slots.length === 0);
    assert.equal(fake.calls.length, 3);
    return fake.calls[1].request.task.match(/İstek:\n(\S+)/)[1];
  };
  assert.equal(await order(60_000), "yuksek");
  assert.equal(await order(10), "dusuk");
});

test("Çökme sonrası artık süreç kapatılır, çıktı korunur ve iş kendiliğinden yinelenmez", async (context) => {
  const file = tempFile(context);
  const child = spawn(process.execPath, [fileURLToPath(new URL("crash-child.js", import.meta.url)), file], { stdio: ["ignore", "pipe", "inherit"] });
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  await new Promise((resolve) => child.on("close", resolve));
  const orphan = Number(output.trim());
  assert.doesNotThrow(() => process.kill(orphan, 0), "Artık süreç testin başında açık olmalı");

  const db = openDatabase(file, "demo");
  const fake = scripted(() => ok({ ozet: "İkinci çıktı" }));
  const { engine, view } = createTestEngine(context, db, fake);
  try {
    const { id } = db.prepare("SELECT id FROM tasks").get();
    await engine.start();
    await tick();
    assert.throws(() => process.kill(orphan, 0));
    assert.equal(fake.calls.length, 0);
    let task = view(id);
    assert.equal(task.status, "interrupted");
    assert.deepEqual(task.report.results.map((item) => [item.status, item.output]), [["completed", "İlk çıktı"], ["interrupted", null]]);
    assert.equal(engine.queueState().slots.length, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM file_locks").get().n, 0);

    engine.resumeTask(id);
    task = await until(() => view(id).status === "completed" && view(id));
    assert.equal(fake.calls.length, 1);
    assert.match(fake.calls[0].task, /İlk çıktı/);
  } finally {
    await engine.close();
    db.close();
  }
});

test("Yeniden açılışta başkasına ait süreç kapatılmaz, belirsiz süreç sağlayıcıyı kapalı tutar", async (context) => {
  for (const [state, slots] of [["other", 0], ["unknown", 1]]) {
    const db = openTemp(context);
    const fake = scripted(() => ok());
    const seed = createTestEngine(context, db, { adapterFor: () => null });
    seed.engine.createTask({ request: "A", agentId: "backend-developer" });
    db.exec(`INSERT INTO runs (id, step_id, agent_id, agent_version, provider, adapter, model, task, status, pid, spawned_at, started_at)
      SELECT 'r', id, agent_id, 1, 'codex', 'codex', 'm', 't', 'interrupted', 4, 1, 'x' FROM steps;
      UPDATE steps SET status = 'running'; INSERT INTO provider_slots VALUES ('codex', 'r');`);
    let kills = 0;
    const { engine } = createTestEngine(context, db, { ...fake, processes: { inspect: async () => state, kill: async () => { kills += 1; return true; } } });
    await engine.start();
    assert.equal(kills, 0);
    assert.equal(engine.queueState().slots.length, slots);
  }
});
