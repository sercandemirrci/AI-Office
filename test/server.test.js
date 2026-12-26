import assert from "node:assert/strict";
import test from "node:test";
import { openInBrowser } from "../src/server/browser.ts";
import { openServer, until } from "./helpers.js";

test("Sağlık denetimi yerel servisin durumunu önbelleğe almadan döndürür", async (context) => {
  const { call } = openServer(context);
  const response = await call("GET", "/api/health");

  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["cache-control"], "no-store");
  assert.deepEqual(response.json(), { status: "ok", mode: "demo" });
});

test("Yabancı adres, kaynak ve içerik türü reddedilir", async (context) => {
  const { call, host } = openServer(context);
  const body = { name: "Deneme" };
  assert.equal((await call("GET", "/api/agents", undefined, { host: "saldirgan.example" })).statusCode, 403);
  assert.equal((await call("POST", "/api/departments", body, { origin: "https://saldirgan.example" })).statusCode, 403);
  assert.equal((await call("POST", "/api/departments", body, { origin: "null" })).statusCode, 403);
  assert.equal((await call("POST", "/api/departments", JSON.stringify(body), { "content-type": "text/plain" })).statusCode, 415);
  assert.equal((await call("GET", "/api/departments")).json().length, 4);
  assert.equal((await call("POST", "/api/departments", body, { origin: `http://${host}` })).statusCode, 201);
});

test("API ajanı ekler, düzenler, kapatır ve geçmişini gösterir", async (context) => {
  const { call, engine } = openServer(context);
  await engine.start();
  const input = { name: "Veri Analisti", departmentId: "yonetim", expertise: "Veri", instruction: "Veriyi özetle.", provider: "claude" };
  const created = await call("POST", "/api/agents", input);
  assert.equal(created.statusCode, 201);
  const { id } = created.json();

  assert.equal((await call("PATCH", `/api/agents/${id}`, { expectedVersion: 1, changes: { provider: "codex" } })).json().version, 2);
  assert.equal((await call("PATCH", `/api/agents/${id}`, { expectedVersion: 1, changes: { name: "Eski" } })).statusCode, 409);
  const task = await call("POST", "/api/projects/genel/tasks", { request: "Satışları özetle", agentId: id });
  assert.equal(task.statusCode, 202);
  await until(async () => (await call("GET", `/api/projects/genel/tasks/${task.json().id}`)).json().status === "completed");
  assert.equal((await call("PUT", `/api/agents/${id}/status`, { status: "disabled" })).json().status, "disabled");
  assert.equal((await call("POST", "/api/projects/genel/tasks", { request: "Yeni iş", agentId: id })).statusCode, 409);

  const detail = (await call("GET", `/api/agents/${id}`)).json();
  assert.deepEqual(detail.versions.map((item) => item.provider), ["codex", "claude"]);
  const history = (await call("GET", `/api/projects/genel/agents/${id}/runs`)).json();
  assert.deepEqual(history.map((item) => item.agentVersion), [2]);
});

test("API bilinmeyen alanı, yanlış türü ve olmayan kaydı reddeder", async (context) => {
  const { call } = openServer(context);
  const changes = (value) => call("PATCH", "/api/agents/genel-mudur", { expectedVersion: 1, changes: value });
  assert.equal((await changes({ provider: "baska" })).statusCode, 400);
  assert.equal((await changes({ status: "active" })).statusCode, 400);
  assert.equal((await changes({})).statusCode, 400);
  assert.equal((await changes({ permissions: ["yonetici"] })).statusCode, 400);
  assert.equal((await call("PATCH", "/api/agents/genel-mudur", { expectedVersion: "1", changes: { name: "A" } })).statusCode, 400);
  assert.equal((await call("GET", "/api/agents/yok")).statusCode, 404);
  assert.equal((await call("GET", "/api/agents/genel-mudur")).json().version, 1);
});


test("API görevi yanıtlatır, durdurur, devam ettirir ve iptal eder", async (context) => {
  const { call, engine } = openServer(context);
  await engine.start();
  const status = (id, expected) => until(async () => (await call("GET", `/api/projects/genel/tasks/${id}`)).json().status === expected, expected);
  const create = async (body) => (await call("POST", "/api/projects/genel/tasks", body)).json().id;

  const unclear = await create({ request: "Tanıtım hazırla", scenario: "belirsiz" });
  await status(unclear, "waiting_user");
  assert.equal((await call("POST", `/api/projects/genel/tasks/${unclear}/resume`)).statusCode, 409);
  assert.equal((await call("POST", `/api/projects/genel/tasks/${unclear}/answer`, { answer: "Küçük işletmeler" })).statusCode, 200);
  await status(unclear, "completed");

  const slow = await create({ request: "Uzun iş", agentId: "is-analisti", scenario: "yavas" });
  await status(slow, "running");
  assert.equal((await call("POST", "/api/queue/stop")).json().stopped, true);
  await status(slow, "interrupted");
  const waiting = await create({ request: "Bekleyen iş", agentId: "is-analisti" });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal((await call("GET", `/api/projects/genel/tasks/${waiting}`)).json().status, "queued");
  assert.equal((await call("POST", "/api/queue/start")).json().stopped, false);
  await status(waiting, "completed");
  assert.equal((await call("POST", `/api/projects/genel/tasks/${slow}/cancel`)).json().status, "cancelled");
  assert.equal((await call("POST", `/api/projects/genel/tasks/${slow}/cancel`)).statusCode, 409);
  assert.equal((await call("POST", "/api/projects/genel/tasks", { request: "x", writes: ["../disari"], agentId: "backend-developer" })).statusCode, 400);
});

test("UTF-8 olmayan metin bozuk kaydedilmek yerine reddedilir", async (context) => {
  const { call } = openServer(context);
  const headers = { "content-type": "application/json" };
  const send = (encoding) => call("POST", "/api/projects", Buffer.from('{"name":"Ölçü"}', encoding), headers);
  assert.equal((await send("latin1")).statusCode, 400);
  assert.equal((await send("utf8")).json().name, "Ölçü");
});

test("Tarayıcı açılamazsa uygulama durmaz", async (context) => {
  const root = process.env.SystemRoot;
  context.after(() => { process.env.SystemRoot = root; });
  process.env.SystemRoot = "C:\\olmayan-klasor";
  openInBrowser("http://127.0.0.1:4748/");
  // Yakalanmayan hata bu bekleme sırasında testi düşürür.
  await new Promise((resolve) => setTimeout(resolve, 200));
});
