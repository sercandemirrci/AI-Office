import assert from "node:assert/strict";
import test from "node:test";
import { nextAfter } from "../src/server/schedule/rule.ts";
import { openServer, openTempWorkspace, tempFolder, until } from "./helpers.js";

const refuses = (statusCode) => (error) => error.statusCode === statusCode;
const at = (text) => Date.parse(text);
const day = 24 * 60 * 60_000;
const everyDay = { type: "weekly", days: [1, 2, 3, 4, 5, 6, 7], time: "09:00" };
const fields = (extra = {}) => ({
  request: "Günlük özet", agentId: "is-analisti", priority: 2, review: false, scenario: null, rule: everyDay, zone: "Europe/Istanbul", catchUp: true, ...extra,
});
// 1 Şubat 2027 Pazartesi, İstanbul'da 09:00.
const monday = at("2027-02-01T06:00:00Z");
const runs = (workspace, id) => workspace.scheduler.get("genel", id).runs.map((run) => [run.plannedAt, run.status]);
const tasks = (workspace) => workspace.views.listTasks("genel");
const notices = (workspace, kind) => workspace.notifications.list().items.filter((item) => item.kind === kind);

test("Takvim kuralı saat dilimine, kısa aya ve yaz saatine uyar", () => {
  const list = (rule, zone, from, count) => {
    const result = [];
    for (let time = at(from); result.length < count; ) {
      time = nextAfter(rule, zone, time);
      if (time === null) break;
      result.push(new Date(time).toISOString());
    }
    return result;
  };
  assert.deepEqual(list({ type: "weekly", days: [1, 5], time: "09:00" }, "Europe/Istanbul", "2027-01-31T00:00:00Z", 3), [
    "2027-02-01T06:00:00.000Z", "2027-02-05T06:00:00.000Z", "2027-02-08T06:00:00.000Z",
  ]);
  assert.deepEqual(list({ type: "monthly", day: 31, time: "18:30" }, "Europe/Istanbul", "2027-01-31T20:00:00Z", 3), [
    "2027-02-28T15:30:00.000Z", "2027-03-31T15:30:00.000Z", "2027-04-30T15:30:00.000Z",
  ]);
  // 28 Mart 02:30 yoktur ve ileri kayar. 31 Ekim 02:30 iki kez yaşanır ve bir kez çalışır.
  const night = { type: "weekly", days: [7], time: "02:30" };
  assert.deepEqual(list(night, "Europe/Berlin", "2027-03-27T00:00:00Z", 2), ["2027-03-28T01:30:00.000Z", "2027-04-04T00:30:00.000Z"]);
  assert.deepEqual(list(night, "Europe/Berlin", "2027-10-30T00:00:00Z", 2), ["2027-10-31T00:30:00.000Z", "2027-11-07T01:30:00.000Z"]);
  assert.deepEqual(list({ type: "once", date: "2027-02-01", time: "09:00" }, "America/New_York", "2027-01-01T00:00:00Z", 2), ["2027-02-01T14:00:00.000Z"]);
});

test("Zamanı gelen iş bir kez sıraya girer ve sonucu bildirilir", async (context) => {
  const workspace = openTempWorkspace(context);
  await workspace.start();
  const { scheduler } = workspace;
  const { id, nextAt } = scheduler.create("genel", fields(), monday - 1);
  assert.equal(nextAt, monday);
  scheduler.tick(monday - 1);
  assert.equal(tasks(workspace).length, 0);
  for (let count = 0; count < 5; count += 1) scheduler.tick(monday + count * 15_000);
  assert.deepEqual(runs(workspace, id), [[monday, "started"]]);
  assert.equal(tasks(workspace).length, 1);
  assert.equal(scheduler.get("genel", id).nextAt, monday + day);
  await until(() => tasks(workspace)[0].status === "completed");
  assert.equal(notices(workspace, "teslim").length, 1);
  assert.equal(notices(workspace, "zaman").length, 0);
  // Rapor arşive girer ve zamanlanan işin sonucu listeden izlenir.
  assert.equal(workspace.files.list("genel").filter((file) => file.kind === "rapor").length, 1);
  assert.equal(scheduler.get("genel", id).runs[0].taskStatus, "completed");

  const once = scheduler.create("genel", fields({ rule: { type: "once", date: "2027-02-01", time: "10:00" } }), monday);
  scheduler.tick(monday + 60 * 60_000);
  scheduler.tick(monday + 2 * 60 * 60_000);
  assert.deepEqual(runs(workspace, once.id), [[monday + 60 * 60_000, "started"]]);
  assert.equal(scheduler.get("genel", once.id).nextAt, null);
});

test("Uykudan sonra yalnızca son kaçırılan çalışma sıraya girer, telafi kapalıysa hiçbiri girmez", async (context) => {
  const workspace = openTempWorkspace(context);
  await workspace.start();
  const { scheduler } = workspace;
  const on = scheduler.create("genel", fields(), monday - 1);
  const off = scheduler.create("genel", fields({ request: "Telafisiz", catchUp: false }), monday - 1);
  const wake = monday + 2 * day + 3 * 60 * 60_000;
  scheduler.tick(wake);
  scheduler.tick(wake + 15_000);
  assert.deepEqual(runs(workspace, on.id), [[monday + 2 * day, "caught_up"], [monday + day, "missed"], [monday, "missed"]]);
  assert.deepEqual(runs(workspace, off.id), [[monday + 2 * day, "missed"], [monday + day, "missed"], [monday, "missed"]]);
  assert.deepEqual(tasks(workspace).map((task) => task.request), ["Günlük özet"]);
  assert.deepEqual(notices(workspace, "zaman").map((item) => item.text).sort(), [
    "AI Office kapalıyken veya bilgisayar uyurken 3 çalışma kaçırıldı. Sonuncusu sıraya alındı.",
    "AI Office kapalıyken veya bilgisayar uyurken 3 çalışma kaçırıldı. Telafi kapalı olduğu için sıraya alınmadı.",
  ]);
  // Kısa gecikme kaçırılmış sayılmaz.
  scheduler.tick(monday + 3 * day + 60_000);
  assert.equal(runs(workspace, off.id)[0][1], "started");
});

test("Yeniden başlatma kaçırılan işi bir kez telafi eder", async (context) => {
  const root = tempFolder(context);
  const realNow = Date.now;
  context.after(() => { Date.now = realNow; });
  const first = openTempWorkspace(context, { root });
  await first.start();
  const { id, nextAt } = first.scheduler.create("genel", fields());
  await first.close();

  // Uygulama iki gün kapalı kaldı.
  Date.now = () => nextAt + day + 60 * 60_000;
  for (let restart = 0; restart < 3; restart += 1) {
    const workspace = openTempWorkspace(context, { root });
    await workspace.start();
    assert.deepEqual(runs(workspace, id), [[nextAt + day, "caught_up"], [nextAt, "missed"]]);
    assert.equal(tasks(workspace).length, 1);
    assert.equal(notices(workspace, "zaman").length, 1);
    await workspace.close();
  }
});

test("Kayıt yarıda kalırsa görev de oluşmaz, sonraki kontrolde tek iş oluşur", async (context) => {
  const workspace = openTempWorkspace(context);
  await workspace.start();
  const { scheduler, db } = workspace;
  const { id } = scheduler.create("genel", fields(), monday - 1);
  db.exec("CREATE TRIGGER kesinti BEFORE INSERT ON schedule_runs BEGIN SELECT RAISE(ABORT, 'kesinti'); END");
  context.mock.method(console, "error", () => {});
  scheduler.tick(monday);
  assert.equal(tasks(workspace).length, 0);
  assert.equal(scheduler.get("genel", id).nextAt, monday);
  db.exec("DROP TRIGGER kesinti");
  scheduler.tick(monday + 15_000);
  scheduler.tick(monday + 30_000);
  assert.equal(tasks(workspace).length, 1);
});

test("Önceki çalışma sürerken, ajan kapalıyken ve proje arşivdeyken yeni iş birikmez", async (context) => {
  const workspace = openTempWorkspace(context);
  await workspace.start();
  const { scheduler, engine, office, projects } = workspace;
  const { id } = scheduler.create("genel", fields({ scenario: "yavas" }), monday - 1);
  scheduler.tick(monday);
  scheduler.tick(monday + day);
  assert.deepEqual(runs(workspace, id).map(([, status]) => status), ["skipped", "started"]);
  assert.equal(tasks(workspace).length, 1);
  engine.cancelTask(tasks(workspace)[0].id);

  office.setAgentStatus("is-analisti", "disabled");
  scheduler.tick(monday + 2 * day);
  assert.equal(runs(workspace, id)[0][1], "failed");
  assert.match(notices(workspace, "zaman")[0].text, /Etkin olmayan ajana/);
  assert.equal(tasks(workspace).length, 1);

  const project = projects.create({ name: "Diğer" });
  const other = scheduler.create(project.id, fields({ agentId: null }), monday - 1);
  projects.update(project.id, { status: "archived" });
  const before = workspace.notifications.list().items.length;
  scheduler.tick(monday + 2 * day);
  assert.equal(scheduler.get(project.id, other.id).nextAt, monday + 3 * day);
  assert.deepEqual(scheduler.get(project.id, other.id).runs, []);
  assert.equal(workspace.notifications.list().items.length, before);
  assert.throws(() => scheduler.setStatus(project.id, other.id, "active"), refuses(409));
});

test("Duraklatılan iş kaçırılmış sayılmaz, acil durdurmada sıraya giren iş başlamaz", async (context) => {
  const workspace = openTempWorkspace(context);
  await workspace.start();
  const { scheduler, engine } = workspace;
  const { id } = scheduler.create("genel", fields(), monday - 1);
  scheduler.setStatus("genel", id, "paused", monday - 1);
  scheduler.tick(monday + 3 * day);
  assert.equal(scheduler.setStatus("genel", id, "active", monday + 3 * day + 1).nextAt, monday + 4 * day);
  assert.deepEqual(runs(workspace, id), []);

  workspace.stopAll();
  scheduler.tick(monday + 4 * day);
  assert.equal(tasks(workspace)[0].status, "queued");
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(tasks(workspace)[0].status, "queued");
  engine.clearStop();
  await until(() => tasks(workspace)[0].status === "completed");

  scheduler.setStatus("genel", id, "archived", monday + 4 * day);
  scheduler.tick(monday + 9 * day);
  assert.equal(runs(workspace, id).length, 1);
  assert.throws(() => scheduler.update("genel", id, { request: "Yeni" }), refuses(409));
});

test("Zamanlama API'si geçersiz girdiyi ve başka projenin kaydını kabul etmez", async (context) => {
  const { call } = openServer(context);
  const url = "/api/projects/genel/schedules";
  const created = (await call("POST", url, fields())).json();
  assert.equal(created.status, "active");
  for (const [bad, code] of [
    [{ rule: { type: "weekly", days: [], time: "09:00" } }, 400], [{ rule: { type: "weekly", days: [8], time: "09:00" } }, 400],
    [{ rule: { type: "weekly", days: [1], time: "25:00" } }, 400], [{ rule: { type: "once", date: "2027-02-30", time: "09:00" } }, 400],
    [{ rule: { type: "once", date: "2020-01-01", time: "09:00" } }, 400], [{ zone: "Mars/Kuzey" }, 400], [{ request: "  " }, 400],
    [{ agentId: "yok" }, 404], [{ origin: "user" }, 400],
  ]) assert.equal((await call("POST", url, fields(bad))).statusCode, code, JSON.stringify(bad));
  const edited = (await call("PATCH", `${url}/${created.id}`, { rule: { type: "monthly", day: 1, time: "08:00" }, agentId: null })).json();
  assert.deepEqual([edited.rule.type, edited.agentId], ["monthly", null]);
  assert.equal((await call("PUT", `${url}/${created.id}/status`, { status: "paused" })).json().status, "paused");

  const project = (await call("POST", "/api/projects", { name: "Diğer" })).json();
  assert.equal((await call("PATCH", `/api/projects/${project.id}/schedules/${created.id}`, { priority: 1 })).statusCode, 404);
  assert.deepEqual((await call("GET", `/api/projects/${project.id}/schedules`)).json(), []);
  const real = openServer(context, "gercek", { adapters: undefined });
  assert.equal((await real.call("POST", url, fields({ scenario: "basarili" }))).statusCode, 400);
});

test("Teslim, hata, soru, kota ve onay birer kez bildirilir", async (context) => {
  const { call, workspace } = openServer(context);
  await workspace.start();
  const { engine, notifications, approvals, views } = workspace;
  const finish = async (input, status) => {
    const id = engine.createTask(input);
    await until(() => views.getTask("genel", id).status === status, status);
    return id;
  };
  const done = await finish({ request: "Biten iş\nikinci satır", agentId: "is-analisti" }, "completed");
  await finish({ request: "Hatalı iş", agentId: "is-analisti", scenario: "hata" }, "failed");
  const asked = await finish({ request: "Belirsiz iş", scenario: "belirsiz" }, "waiting_user");
  await finish({ request: "Merhaba", agentId: "is-analisti", kind: "chat" }, "completed").catch(() => {});
  await finish({ request: "Kotalı iş", agentId: "is-analisti", scenario: "kota" }, "waiting_quota");
  const count = (kind) => notices(workspace, kind).length;
  assert.deepEqual(["teslim", "hata", "soru", "kota"].map(count), [1, 1, 1, 1]);
  assert.deepEqual([notices(workspace, "teslim")[0].subject, notices(workspace, "teslim")[0].taskId], ["Biten iş", done]);

  // Aynı olay yeniden işlenirse yeni bildirim oluşmaz.
  notifications.taskChanged(done);
  notifications.taskChanged(asked);
  engine.closeQuota("claude", "Abonelik kotası dolu.", null);
  assert.deepEqual(["teslim", "soru", "kota"].map(count), [1, 1, 1]);

  const request = approvals.request("yetki_genislet", { agentId: "is-analisti", expectedVersion: 1, permissions: ["oku", "taslak", "test"] });
  assert.equal(notices(workspace, "onay")[0].read, false);
  approvals.reject(request.id, request.digest);
  assert.equal(notices(workspace, "onay")[0].read, true);

  const { unread, items } = (await call("GET", "/api/notifications")).json();
  assert.equal(unread, items.filter((item) => !item.read).length);
  const one = items.find((item) => !item.read);
  assert.equal((await call("POST", "/api/notifications/read", { id: one.id })).json().unread, unread - 1);
  assert.equal((await call("POST", "/api/notifications/read", { through: items[0].id })).json().unread, 0);
  assert.equal((await call("POST", "/api/notifications/read", {})).statusCode, 400);
});
