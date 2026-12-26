import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createServer } from "../src/server/app.ts";
import { approvalLifetimeMs } from "../src/server/approvals/approvals.ts";
import { createSessions } from "../src/server/session.ts";
import { openServer, openTempWorkspace, until } from "./helpers.js";

const refuses = (statusCode) => (error) => error.statusCode === statusCode;

test("Giriş bağlantısı bir kez çalışır ve oturum çerezi betikten okunamaz", async (context) => {
  const { bare, sessions } = openServer(context);
  const old = sessions.issueTicket();
  const ticket = sessions.issueTicket();
  const open = (key) => bare("GET", `/giris?anahtar=${key}`);

  assert.equal((await open(old)).headers["set-cookie"], undefined);
  const first = await open(ticket);
  assert.equal(first.statusCode, 303);
  assert.equal(first.headers.location, "/");
  assert.match(first.headers["set-cookie"], /^ai_office_demo=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict$/);
  assert.equal((await open(ticket)).headers["set-cookie"], undefined);
  assert.equal((await open("")).headers["set-cookie"], undefined);

  const cookie = first.headers["set-cookie"].split(";")[0];
  assert.equal((await bare("GET", "/api/agents", undefined, { cookie })).statusCode, 200);
});

test("Oturumsuz, CSRF anahtarsız ve diğer moda ait istek reddedilir", async (context) => {
  const { bare, login, call } = openServer(context);
  const { cookie } = login;
  for (const url of ["/api/agents", "/api/session", "/api/events", "/api/projects/genel/tasks", "/%61pi/agents", "/api/backups"]) {
    assert.equal((await bare("GET", url)).statusCode, 401, url);
  }
  assert.equal((await bare("GET", "/api/health")).statusCode, 200);
  assert.equal((await bare("GET", "/api/agents", undefined, { cookie: cookie.replace("demo", "gercek") })).statusCode, 401);

  const add = (headers) => bare("POST", "/api/departments", { name: "Deneme" }, headers);
  assert.equal((await add({ cookie })).statusCode, 403);
  assert.equal((await add({ cookie, "x-csrf-token": "yanlis" })).statusCode, 403);
  assert.equal((await add({ "x-csrf-token": login["x-csrf-token"] })).statusCode, 401);
  assert.equal((await call("GET", "/api/departments")).json().length, 4);
  assert.equal((await add(login)).statusCode, 201);
  assert.match((await call("GET", "/api/session")).headers["content-security-policy"], /default-src 'self'/);
});

test("Akış her bağlantıda ve her değişiklikte sıra numarası bildirir, içerik taşımaz", async (context) => {
  const workspace = openTempWorkspace(context);
  await workspace.start();
  const sessions = createSessions("demo");
  const cookie = sessions.open(sessions.issueTicket()).split(";")[0];
  const port = 40_000 + Math.floor(Math.random() * 20_000);
  const app = createServer({ workspace, sessions, port });
  await app.listen({ host: "127.0.0.1", port });
  context.after(() => app.close());

  async function connect() {
    const stop = new AbortController();
    const response = await fetch(`http://127.0.0.1:${port}/api/events`, { headers: { cookie }, signal: stop.signal });
    const seen = { text: "", stop: () => stop.abort() };
    void (async () => {
      for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) seen.text += chunk;
    })().catch(() => {});
    seen.revision = () => Number([...seen.text.matchAll(/event: degisiklik\ndata: (\d+)/g)].at(-1)?.[1] ?? 0);
    await until(() => seen.revision() > 0, "ilk bildirim");
    return seen;
  }

  const first = await connect();
  const before = first.revision();
  workspace.engine.createTask({ request: "Gizli konu", agentId: "is-analisti" });
  await until(() => first.revision() > before, "değişiklik bildirimi");
  assert.equal(first.text.includes("Gizli"), false);
  first.stop();
  const lost = first.revision();
  workspace.engine.createTask({ request: "Kopukken eklenen", agentId: "is-analisti" });
  await until(() => workspace.changes.revision() > lost);
  // Yeniden bağlanan panel, kopukken oluşan değişikliği ilk bildirimde öğrenir.
  const second = await connect();
  assert.ok(second.revision() > lost);
  await app.close();
});

test("Yetki genişletme yalnızca onayla ve bir kez uygulanır", async (context) => {
  const { call, workspace } = openServer(context);
  const url = "/api/agents/is-analisti";
  const before = (await call("GET", url)).json();
  const permissions = [...before.permissions, "test"];
  assert.equal((await call("PATCH", url, { expectedVersion: 1, changes: { permissions } })).statusCode, 403);
  assert.equal((await call("POST", `${url}/permission-request`, { expectedVersion: 1, permissions: ["oku"] })).statusCode, 400);

  const request = async () => (await call("POST", `${url}/permission-request`, { expectedVersion: (await call("GET", url)).json().version, permissions })).json();
  const decide = (item, what, digest = item.digest) => call("POST", `/api/approvals/${item.id}/${what}`, { digest });

  const rejected = await request();
  assert.equal((await decide(rejected, "reject")).json().status, "rejected");
  assert.equal((await decide(rejected, "approve")).statusCode, 409);
  assert.deepEqual((await call("GET", url)).json().permissions, before.permissions);

  const item = await request();
  assert.match(item.preview.after, /Test çalıştırma/);
  assert.equal((await decide(item, "approve", "0".repeat(64))).statusCode, 409);
  const both = await Promise.all([decide(item, "approve"), decide(item, "approve")]);
  assert.deepEqual(both.map((response) => response.statusCode).sort(), [200, 409]);
  const after = (await call("GET", url)).json();
  assert.deepEqual([after.version, after.permissions], [2, permissions]);

  // Onaylı yetki sonraki düzenlemede korunur, bırakıldıktan sonra yeniden onay ister.
  assert.equal(workspace.office.updateAgent("is-analisti", 2, { expertise: "Yeni" }).permissions.includes("test"), true);
  workspace.office.updateAgent("is-analisti", 3, { permissions: ["oku"] });
  assert.throws(() => workspace.office.updateAgent("is-analisti", 4, { permissions: ["oku", "test"] }), refuses(403));
});

test("Hedefi değişen, süresi dolan, durdurulan veya önceki oturumdan kalan onay kullanılamaz", async (context) => {
  const { workspace } = openServer(context);
  const { approvals, office } = workspace;
  const request = () => approvals.request("yetki_genislet", {
    agentId: "is-analisti", expectedVersion: office.getAgent("is-analisti").version, permissions: ["oku", "taslak", "test"],
  });
  const status = (item) => approvals.get(item.id).status;

  const changed = request();
  office.updateAgent("is-analisti", 1, { expertise: "Başka" });
  await assert.rejects(approvals.approve(changed.id, changed.digest), refuses(409));

  const replaced = request();
  const old = request();
  assert.equal(status(replaced), "expired");
  const realNow = Date.now;
  context.after(() => { Date.now = realNow; });
  Date.now = () => realNow() + approvalLifetimeMs + 1;
  await assert.rejects(approvals.approve(old.id, old.digest), refuses(409));
  Date.now = realNow;

  const stopped = request();
  workspace.stopAll();
  const left = request();
  approvals.start();
  for (const item of [changed, old, stopped, left]) assert.equal(status(item), "expired");
  assert.equal(office.getAgent("is-analisti").permissions.includes("test"), false);
});

test("Kalıcı silme arşiv ve onay ister, yalnızca seçilen kaydı siler", async (context) => {
  const { call, workspace } = openServer(context);
  const { files, backups, approvals, directory, search } = workspace;
  const add = async (name) => (await call("POST", "/api/projects/genel/files", { name, content: "Baykuş notu" })).json();
  const [file, other] = [await add("a.txt"), await add("b.txt")];
  const url = `/api/projects/genel/files/${file.id}`;
  assert.equal((await call("POST", `${url}/delete-request`)).statusCode, 409);
  await call("PUT", `${url}/status`, { status: "archived" });
  const project = (await call("POST", "/api/projects", { name: "Diğer" })).json();
  assert.equal((await call("POST", `/api/projects/${project.id}/files/${file.id}/delete-request`)).statusCode, 404);

  const item = (await call("POST", `${url}/delete-request`)).json();
  assert.equal(item.projectId, "genel");
  assert.equal((await call("GET", url)).statusCode, 200);
  assert.equal((await call("POST", `/api/approvals/${item.id}/approve`, { digest: item.digest })).json().status, "applied");
  assert.equal((await call("GET", url)).statusCode, 404);
  assert.equal(existsSync(join(directory, "dosyalar", "genel", file.id)), false);
  assert.deepEqual(files.list("genel").map((entry) => entry.id), [other.id]);
  assert.equal(search("genel", "baykuş").length, 1);

  const first = backups.create();
  await new Promise((resolve) => setTimeout(resolve, 5));
  const latest = backups.create();
  assert.throws(() => approvals.request("yedek_sil", { backupId: latest.id }), refuses(409));
  assert.throws(() => approvals.request("yedek_sil", { backupId: "../ana" }), refuses(404));
  const removal = (await call("POST", `/api/backups/${first.id}/delete-request`)).json();
  await approvals.approve(removal.id, removal.digest);
  assert.deepEqual(backups.list().map((entry) => entry.id), [latest.id]);
  assert.equal(existsSync(join(directory, "yedekler", `eksik-${first.id}`)), false);
});

test("Ajan görüşmesi projeye özeldir, önceki yanıtı taşır ve planlayıcı çağırmaz", async (context) => {
  const inputs = [];
  const adapterFor = (provider) => ({
    name: "demo", model: "sahte", connect: async () => {},
    run: async (request) => {
      inputs.push({ provider, task: request.task, role: request.role });
      return { status: "completed", data: { ozet: `Yanıt ${inputs.length}` }, detail: null, usage: null, durationMs: 1, retryable: false, closed: true };
    },
  });
  const { call, workspace } = openServer(context, "demo", { adapterFor });
  await workspace.start();
  const project = (await call("POST", "/api/projects", { name: "Diğer" })).json();
  const url = (id) => `/api/projects/${id}/agents/satis-uzmani/messages`;
  const say = async (id, text) => {
    const { taskId } = (await call("POST", url(id), { text })).json();
    return until(async () => (await call("GET", url(id))).json().find((item) => item.taskId === taskId && item.reply));
  };
  assert.equal((await say("genel", "Merhaba")).reply, "Yanıt 1");
  await say("genel", "Devam edelim");
  await say(project.id, "Başka konu");
  assert.match(inputs[1].task, /Önceki görüşme[^]*Merhaba[^]*Yanıt 1/);
  assert.equal(inputs[2].task.includes("Merhaba"), false);
  assert.ok(inputs.every((item) => item.role === "Satış Uzmanı"));
  assert.deepEqual((await call("GET", url("genel"))).json().map((item) => item.text), ["Merhaba", "Devam edelim"]);
  // Görüşme Kanban'ı ve rapor arşivini doldurmaz.
  assert.deepEqual((await call("GET", "/api/projects/genel/tasks")).json(), []);
  assert.deepEqual((await call("GET", "/api/projects/genel/files")).json(), []);
  assert.equal((await call("GET", "/api/projects/genel/agents/yok/messages")).statusCode, 404);
});

test("Etkinlik özeti ajanın durumunu verir, görev içeriğini vermez", async (context) => {
  const { call, workspace } = openServer(context);
  await workspace.start();
  const create = (body) => call("POST", "/api/projects/genel/tasks", body);
  await create({ request: "Gizli konu", agentId: "is-analisti", scenario: "yavas" });
  await create({ request: "Sıradaki", agentId: "satis-uzmani" });
  const response = await call("GET", "/api/activity");
  assert.equal(response.body.includes("Gizli"), false);
  assert.deepEqual(response.json().map((item) => [item.agentId, item.status]), [["is-analisti", "running"], ["satis-uzmani", "queued"]]);
  const [queued, running] = (await call("GET", "/api/projects/genel/tasks")).json();
  assert.deepEqual([running.agentId, running.stepsDone, running.stepsTotal, queued.status], ["is-analisti", 0, 1, "queued"]);
});
