import assert from "node:assert/strict";
import test from "node:test";
import { openServer, openTempWorkspace, tempFolder, until } from "./helpers.js";

const refuses = (statusCode) => (error) => error.statusCode === statusCode;
const day = 24 * 60 * 60_000;
const quota = (state, resetsAt = null) => ({ source: "Sahte", state, windows: [], resetsAt });

// Gerçek istemci yerine geçen, her okumayı ve model çağrısını sayan bağdaştırıcılar.
function fakes() {
  const state = {
    account: "hesap-1", plan: "pro", reasons: [], quota: { claude: null, codex: quota("open") }, connects: 0, runs: [], result: {},
  };
  const adapter = (name) => ({
    name, model: "sahte",
    async connect(provider, confirmation) {
      state.connects += 1;
      const reasons = [...state.reasons];
      if (!confirmation) reasons.push("Teyit yok.");
      else if (confirmation.plan !== state.plan) reasons.push("Plan eşleşmiyor.");
      if (confirmation?.account && confirmation.account !== state.account) reasons.push("Hesap değişti.");
      if (state.quota[provider]?.state === "exhausted") reasons.push("Kota dolu.");
      return {
        provider, adapter: name, state: reasons.length ? "blocked" : "ready", reasons, version: "1.0", plan: state.plan, account: state.account,
        quota: state.quota[provider], checkedAt: "", capabilities: {},
      };
    },
    async run(request) {
      state.runs.push(request);
      const base = { status: "completed", data: { ozet: "Hazır" }, detail: null, usage: { input: 5, output: 7 }, durationMs: 1, retryable: false, closed: true, quota: null };
      return { ...base, ...(typeof state.result === "function" ? state.result(request) : state.result) };
    },
  });
  return { state, adapters: { claude: adapter("claude"), codex: adapter("codex") } };
}

const yes = { plan: "pro", paidUsageOff: true };

async function real(context, options = {}) {
  const fake = options.fake ?? fakes();
  const workspace = openTempWorkspace(context, { mode: "gercek", adapters: fake.adapters, root: options.root });
  await workspace.start();
  const status = (id) => workspace.views.getTask("genel", id).status;
  const reach = (id, expected) => until(() => status(id) === expected, `${expected}, şimdi ${status(id)}`);
  const create = (agentId = "is-analisti", extra = {}) => workspace.engine.createTask({ request: "İş", agentId, ...extra });
  return { ...fake, ...workspace, workspace, status, reach, create };
}

test("Teyit yokken gerçek görev kaydedilir ama başlamaz, teyitten sonra yürür", async (context) => {
  const { state, create, status, reach, guard } = await real(context);
  const id = create();
  assert.equal(status(id), "waiting_connection");
  assert.equal(state.runs.length, 0);
  await guard.confirm("codex", yes);
  assert.equal(status(id), "waiting_connection");
  await guard.confirm("claude", yes);
  await reach(id, "completed");
  assert.equal(state.runs.length, 1);
  assert.equal(state.runs[0].confirmation.account, "hesap-1");
});

test("Hatalı plan, okunamayan hesap veya engelli bağlantı teyit edilemez", async (context) => {
  const { state, guard, create, status } = await real(context);
  await assert.rejects(guard.confirm("claude", { ...yes, plan: "max" }), refuses(409));
  state.reasons = ["Ortamda izin verilmeyen değişken var: ANTHROPIC_API_KEY"];
  await assert.rejects(guard.confirm("claude", yes), refuses(409));
  state.reasons = [];
  state.account = null;
  await assert.rejects(guard.confirm("claude", yes), refuses(409));
  assert.equal(status(create()), "waiting_connection");
  assert.equal(state.runs.length, 0);
});

test("Teyit süre, istek sayısı ve yeniden başlatmayla sona erer", async (context) => {
  const root = tempFolder(context);
  const fake = fakes();
  let app = await real(context, { root, fake });
  await app.guard.confirm("claude", { ...yes, runs: 2 });
  for (let index = 0; index < 2; index += 1) await app.reach(app.create(), "completed");
  const third = app.create();
  assert.equal(app.status(third), "waiting_connection");
  assert.match(app.guard.summary()[0].confirmation.reason, /sayısı doldu/);

  await app.guard.confirm("claude", yes);
  await app.reach(third, "completed");
  const realNow = Date.now;
  context.after(() => { Date.now = realNow; });
  Date.now = () => realNow() + 61 * 60_000;
  assert.equal(app.status(app.create()), "waiting_connection");
  Date.now = realNow;
  await app.workspace.close();

  app = await real(context, { root, fake });
  assert.equal(app.guard.summary()[0].confirmation.valid, false);
  assert.equal(app.status(app.create()), "waiting_connection");
  assert.equal(fake.state.runs.length, 3);
  await app.workspace.close();
});

test("Zamanlanmış gerçek görev teyit varken de başlamaz", async (context) => {
  const { state, guard, create, status } = await real(context);
  await guard.confirm("claude", yes);
  const id = create("is-analisti", { origin: "schedule" });
  assert.equal(status(id), "waiting_connection");
  await guard.confirm("claude", yes);
  assert.equal(status(id), "waiting_connection");
  assert.equal(state.runs.length, 0);
});

test("Zamanı gelen gerçek iş yalnızca kullanıcı başlatınca ve geçerli teyitle çalışır", async (context) => {
  const { state, guard, scheduler, engine, views, status, reach, workspace } = await real(context);
  const { nextAt } = scheduler.create("genel", {
    request: "Günlük özet", agentId: "is-analisti", priority: 2, review: false, scenario: null, zone: "Europe/Istanbul", catchUp: true,
    rule: { type: "weekly", days: [1, 2, 3, 4, 5, 6, 7], time: "09:00" },
  });
  await guard.confirm("claude", yes);
  scheduler.tick(nextAt);
  scheduler.tick(nextAt + day);
  const [task, ...others] = views.listTasks("genel");
  assert.equal(others.length, 0);
  assert.deepEqual([task.status, task.origin], ["waiting_connection", "schedule"]);
  assert.equal(workspace.notifications.list().items.filter((item) => item.kind === "hesap").length, 1);
  assert.equal(state.runs.length, 0);

  // Başlatma teyidin yerini tutmaz.
  guard.revoke("claude", "Sınama");
  engine.resumeTask(task.id);
  assert.equal(status(task.id), "waiting_connection");
  assert.equal(state.runs.length, 0);
  await guard.confirm("claude", yes);
  await reach(task.id, "completed");
  assert.equal(state.runs.length, 1);
});

test("Kota beklemesi yeniden açılışta korunur, saat geçmeden ve onaysız çağrı yapılmaz", async (context) => {
  const root = tempFolder(context);
  const fake = fakes();
  const retryAt = Date.now() + day;
  fake.state.result = { status: "waiting_quota", data: null, detail: "Kota dolu", retryAt, quota: quota("exhausted", retryAt) };
  let app = await real(context, { root, fake });
  await app.guard.confirm("claude", yes);
  const first = app.create();
  await app.reach(first, "waiting_quota");
  const second = app.create("satis-uzmani");
  await app.workspace.close();

  app = await real(context, { root, fake });
  await app.guard.confirm("claude", yes);
  assert.deepEqual([app.status(first), app.status(second)], ["waiting_quota", "queued"]);
  assert.deepEqual(app.engine.queueState().pauses.map((item) => ({ ...item })), [{ provider: "claude", kind: "quota", reason: "Kota dolu", retryAt }]);
  assert.throws(() => app.engine.resumeTask(first, { quotaChecked: true }), /açılacak/);
  assert.equal(fake.state.runs.length, 1);
  // Başka sağlayıcıya geçilmez.
  assert.ok(fake.state.runs.every((run) => run.provider === "claude"));

  app.db.exec("UPDATE provider_pauses SET retry_at = 1");
  assert.throws(() => app.engine.resumeTask(first), /kontrol edip onaylayın/);
  fake.state.result = {};
  app.engine.resumeTask(first, { quotaChecked: true });
  await Promise.all([app.reach(first, "completed"), app.reach(second, "completed")]);
  await app.workspace.close();
});

test("Codex kotası yalnızca resmî durum açık deyince açılır", async (context) => {
  const { state, guard, create, reach, status, engine } = await real(context);
  await guard.confirm("codex", yes);
  state.result = { status: "waiting_quota", data: null, detail: "Kota dolu", retryAt: null, quota: quota("exhausted") };
  const id = create("qa-engineer");
  await reach(id, "waiting_quota");
  state.result = {};
  for (const next of [quota("exhausted", 1), quota("unknown")]) {
    state.quota.codex = next;
    await guard.recheck("codex");
    assert.equal(status(id), "waiting_quota", next.state);
  }
  assert.equal(engine.queueState().pauses[0].retryAt, 1);
  assert.equal(state.runs.length, 1);
  state.quota.codex = quota("open");
  await guard.recheck("codex");
  await reach(id, "completed");
  assert.equal(state.runs.length, 2);
});

test("Ücret belirtisi sağlayıcıyı kilitler, yalnızca yeni teyit açar", async (context) => {
  const { state, guard, create, reach, status, engine } = await real(context);
  await guard.confirm("claude", yes);
  state.result = { status: "blocked", data: null, detail: "Ücretli ek kullanım", paidRisk: "Ücretli ek kullanım" };
  const id = create();
  await reach(id, "waiting_connection");
  assert.equal(guard.summary()[0].confirmation.valid, false);
  assert.equal(engine.queueState().pauses[0].kind, "paid");
  state.result = {};
  engine.resumeTask(id);
  assert.equal(status(id), "queued");
  assert.equal(state.runs.length, 1);
  await guard.confirm("claude", yes);
  await reach(id, "completed");
  assert.ok(guard.summary()[0].events.some((event) => event.type === "paid_risk"));
});

test("Kullanım özeti ölçülen değeri gösterir, bilinmeyeni tahmin etmez", async (context) => {
  const { state, guard, create, reach } = await real(context);
  await guard.confirm("claude", yes);
  await reach(create(), "completed");
  state.result = { usage: null };
  await reach(create(), "completed");
  const [claude, codex] = guard.summary();
  assert.deepEqual(claude.quota, { state: "unknown" });
  assert.deepEqual([claude.lastFiveHours.runs, claude.lastFiveHours.inputTokens, claude.lastFiveHours.runsWithoutUsage], [2, 5, 1]);
  assert.deepEqual([codex.lastSevenDays.runs, codex.lastSevenDays.inputTokens], [0, null]);
  assert.equal(JSON.stringify(guard.summary()).includes("hesap-1"), false);
});

test("Gerçek mod API'si teyit ister, demo senaryosunu ve hesap özetini kabul etmez", async (context) => {
  const { adapters, state } = fakes();
  const { call, workspace } = openServer(context, "gercek", { adapters });
  await workspace.start();
  const base = "/api/providers/claude/confirmation";
  assert.equal((await call("POST", "/api/projects/genel/tasks", { request: "x", scenario: "coklu" })).statusCode, 400);
  const id = (await call("POST", "/api/projects/genel/tasks", { request: "x", agentId: "is-analisti" })).json().id;
  for (const body of [{ plan: "pro" }, { plan: "pro", paidUsageOff: false }, { ...yes, runs: 51 }, { ...yes, runs: 0 }]) {
    assert.equal((await call("POST", base, body)).statusCode, 400);
  }
  assert.equal(state.runs.length, 0);
  const confirmed = await call("POST", base, yes);
  assert.equal(confirmed.statusCode, 200);
  assert.equal("account" in confirmed.json(), false);
  assert.equal((await call("GET", "/api/providers")).body.includes("hesap-1"), false);
  await until(async () => (await call("GET", `/api/projects/genel/tasks/${id}`)).json().status === "completed");
  assert.equal((await call("DELETE", base)).json()[0].confirmation.valid, false);
  assert.equal((await call("POST", "/api/providers/baska/recheck")).statusCode, 400);

  const demo = openServer(context);
  assert.equal((await demo.call("POST", base, yes)).statusCode, 409);
});

test("Boştaki ofis 30 dakikada hiç model çağrısı yapmaz", async (context) => {
  const { state, adapters } = fakes();
  context.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: Date.now() });
  const workspace = openTempWorkspace(context, { mode: "gercek", adapters });
  await workspace.start();
  await workspace.guard.confirm("claude", yes);
  await workspace.guard.confirm("codex", yes);
  // Bilinen açılma zamanı olan dolu Codex kotası, zamanlayıcıyı da gözleme dahil eder.
  state.quota.codex = quota("exhausted", Date.now() + 10 * 60_000);
  await workspace.guard.recheck("codex");
  const before = state.connects;
  for (let minute = 0; minute < 30; minute += 1) {
    context.mock.timers.tick(60_000);
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(workspace.office.listAgents().filter((agent) => agent.status === "active").length, 21);
  assert.equal(state.runs.length, 0);
  // 10. ve 25. dakikalarda yalnızca resmî kota durumu okunur.
  assert.equal(state.connects - before, 2);
  context.mock.timers.reset();
});

test("Teyit okunurken gelen ücret uyarısı veya geri alma teyidi geçersiz kılar", async (context) => {
  const { state, guard, create, status } = await real(context);
  for (const interrupt of [() => guard.observed("claude", null, "Ücretli ek kullanım"), () => guard.revoke("claude", "Geri alındı")]) {
    const pending = guard.confirm("claude", yes);
    interrupt();
    await assert.rejects(pending, refuses(409));
  }
  assert.equal(status(create()), "waiting_connection");
  assert.equal(state.runs.length, 0);
});
