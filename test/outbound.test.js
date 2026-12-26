import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test from "node:test";
import { windowsSecrets } from "../src/server/outbound/secret.ts";
import { kinds, maxTextBytes } from "../src/server/outbound/targets.ts";
import { openServer, openTempWorkspace, tempFolder, until } from "./helpers.js";

const refuses = (statusCode) => (error) => error.statusCode === statusCode;
const secrets = {
  protect: async (text) => Buffer.from(text).toString("base64url"),
  reveal: async (value) => Buffer.from(value, "base64url").toString(),
};
const botKey = `1234567890:${"A".repeat(35)}`;

// Gerçek dış hizmet yerine bu bilgisayardaki deneme hedefi kullanılır.
async function target(context, answer = (_request, response) => response.end("ok")) {
  const received = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => { body += chunk; }).on("end", () => {
      received.push(JSON.parse(body));
      answer(request, response);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  context.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));
  return { received, server, address: `http://127.0.0.1:${server.address().port}/al` };
}

async function setup(context, address, options = {}) {
  const tools = openServer(context, "demo", { secrets, ...options });
  const { workspace, call } = tools;
  await workspace.start();
  const taskId = workspace.engine.createTask({ request: "Haftalık özet", agentId: "is-analisti" });
  await until(() => workspace.views.getTask("genel", taskId).status === "completed");
  const channel = (await call("POST", "/api/channels", { kind: "yerel", name: "Deneme hedefi", address })).json();
  const ask = async (text = "Özet hazır: çığ, ışık") =>
    (await call("POST", `/api/projects/genel/tasks/${taskId}/send-request`, { channelId: channel.id, text })).json();
  const approve = (item) => call("POST", `/api/approvals/${item.id}/approve`, { digest: item.digest });
  const sends = async () => (await call("GET", "/api/projects/genel/sends")).json();
  return { ...tools, taskId, channel, ask, approve, sends };
}

test("Dış gönderim onaydan önce yapılmaz, onayla tam olarak bir kez yapılır", async (context) => {
  const { received, address } = await target(context);
  const { ask, approve, sends, call, workspace } = await setup(context, address);
  const rejected = await ask("Reddedilecek");
  assert.equal(rejected.preview.after, "Reddedilecek");
  await call("POST", `/api/approvals/${rejected.id}/reject`, { digest: rejected.digest });
  assert.equal((await approve(rejected)).statusCode, 409);

  const item = await ask();
  assert.equal((await call("POST", `/api/approvals/${item.id}/approve`, { digest: "0".repeat(64) })).statusCode, 409);
  assert.equal(received.length, 0);
  // Çift tıklama ve ikinci sekme.
  const answers = await Promise.all([approve(item), approve(item), approve(item)]);
  assert.deepEqual(answers.map((answer) => answer.statusCode).sort(), [200, 409, 409]);
  assert.equal((await approve(item)).statusCode, 409);
  assert.deepEqual(received, [{ text: "Özet hazır: çığ, ışık" }]);
  assert.deepEqual((await sends()).map((send) => [send.status, send.channelName]), [["sent", "Deneme hedefi"]]);
  // İkinci gönderim yeni onay ister ve ön izlemede açıkça belirtilir.
  assert.match((await ask()).preview.before, /daha önce gönderildi/);
  assert.equal(workspace.notifications.list().items.filter((notice) => notice.kind === "onay").length, 3);
});

test("Sonucu belirsiz gönderim yinelenmez, kullanıcı sonucu işaretleyene kadar yenisi açılmaz", async (context) => {
  let mode = "sessiz";
  const { received, address } = await target(context, (_request, response) => {
    if (mode === "sessiz") return;
    response.statusCode = Number(mode);
    if (mode === "302") response.setHeader("Location", "/baska");
    response.end();
  });
  const { ask, approve, sends, call, taskId, channel } = await setup(context, address, { sendTimeoutMs: 150 });
  const settle = (id, arrived) => call("PUT", `/api/projects/genel/sends/${id}/result`, { arrived });
  assert.equal((await approve(await ask())).statusCode, 502);
  const [lost] = await sends();
  assert.equal(lost.status, "unknown");
  assert.equal(received.length, 1);
  assert.equal((await ask()).error.startsWith("Önceki gönderimin sonucu belirsiz"), true);
  assert.equal((await settle(lost.id, false)).statusCode, 200);
  assert.equal((await settle(lost.id, true)).statusCode, 409);

  mode = "500";
  await approve(await ask());
  assert.equal((await sends())[0].status, "unknown");
  await settle((await sends())[0].id, false);
  for (mode of ["404", "302"]) {
    await approve(await ask());
    assert.equal((await sends())[0].status, "failed", mode);
  }
  assert.equal(received.length, 4);
  assert.equal((await call("GET", "/api/approvals")).json()[0].status, "failed");
  assert.equal((await call("POST", `/api/projects/genel/tasks/${taskId}/send-request`, { channelId: channel.id, text: "ç".repeat(maxTextBytes / 2 + 1) })).statusCode, 400);
});

test("Kapalı hedefe, durdurma sırasında ve çökmeden sonra gönderim tekrarlanmaz", async (context) => {
  const waiting = await target(context, () => {});
  const { ask, approve, sends, workspace } = await setup(context, waiting.address);
  const running = approve(await ask());
  await until(() => waiting.received.length === 1);
  // Gönderim sürerken aynı iş için ikinci istek açılamaz.
  assert.match((await ask()).error, /sonucu belirsiz/);
  workspace.stopAll();
  assert.equal((await running).statusCode, 502);
  assert.equal((await sends())[0].status, "unknown");
  workspace.db.prepare("UPDATE sends SET status = 'sending'").run();
  workspace.outbound.start();
  assert.match((await sends())[0].detail, /Uygulama gönderim sırasında kapandı/);
  assert.equal(waiting.received.length, 1);
  workspace.outbound.settle("genel", (await sends())[0].id, false);
  // Kuyruk yeniden açılmadan gönderim istenemez.
  assert.match((await ask()).error, /Tüm işlemler durduruldu/);
  workspace.engine.clearStop();

  await new Promise((resolve) => { waiting.server.closeAllConnections(); waiting.server.close(resolve); });
  await approve(await ask());
  assert.deepEqual([(await sends())[0].status, (await sends())[0].detail], ["failed", "Hedefe bağlanılamadı. Metin gönderilmedi."]);
});

test("Onaydan sonra kaldırılan bağlantıya ve paylaşıma kapalı projeden gönderim yapılmaz", async (context) => {
  const { received, address } = await target(context);
  const { ask, approve, call, channel } = await setup(context, address);
  const closed = await ask();
  await call("PATCH", "/api/projects/genel", { providerSharing: false });
  assert.equal((await approve(closed)).statusCode, 409);
  assert.match((await ask()).error, /paylaşıma kapalı/);
  await call("PATCH", "/api/projects/genel", { providerSharing: true });
  const removed = await ask();
  assert.deepEqual((await call("DELETE", `/api/channels/${channel.id}`)).json(), []);
  assert.equal((await approve(removed)).statusCode, 409);
  assert.equal(received.length, 0);
});

test("Yalnızca izin listesindeki ücretsiz hedefler kabul edilir", async (context) => {
  const workspace = openTempWorkspace(context, { mode: "gercek", secrets });
  const add = (kind, address, recipient) => workspace.outbound.addChannel({ kind, name: "Hedef", address, recipient });
  for (const [kind, address, recipient] of [
    ["yerel", "https://api.ornek.com/ucretli"], ["yerel", "http://127.0.0.1.ornek.com/"], ["yerel", "http://kullanici:parola@127.0.0.1/"], ["yerel", "http://localhost:80/"],
    ["ntfy", "kisa"], ["ntfy", "https://ornek.com/cok-uzun-konu-adi-123"], ["ntfy", "cok-uzun-konu-adi-123?call=yes"], ["ntfy", "../cok-uzun-konu-adi-123"],
    ["telegram", "anahtar", "1"], ["telegram", botKey, "@kanal"], ["telegram", botKey, "1".repeat(16)], ["telegram", `${botKey}/x?allow_paid_broadcast=true`, "1"], ["telegram", botKey],
  ]) await assert.rejects(add(kind, address, recipient), refuses(400), `${kind} ${address}`);
  await add("ntfy", "https://ntfy.sh/cok-uzun-konu-adi-123");
  await add("telegram", botKey, "-100200300");
  assert.deepEqual(workspace.outbound.channels().map((item) => item.host), ["ntfy.sh", "api.telegram.org"]);

  const ntfy = kinds.ntfy.request(kinds.ntfy.check({ address: "ntfy.sh/cok-uzun-konu-adi-123" }), "Işık");
  assert.deepEqual([ntfy.url, ntfy.body], ["https://ntfy.sh/cok-uzun-konu-adi-123", "Işık"]);
  const telegram = kinds.telegram.request({ address: botKey, recipient: "42" }, "Işık");
  assert.deepEqual([new URL(telegram.url).host, JSON.parse(telegram.body)], ["api.telegram.org", { chat_id: 42, text: "Işık" }]);
  // Demo dışarı hiç bağlanmaz.
  const demo = openTempWorkspace(context, { secrets });
  await assert.rejects(demo.outbound.addChannel({ kind: "ntfy", name: "A", address: "cok-uzun-konu-adi-123" }), refuses(409));
});

test("Bağlantı adresi veritabanına ve yanıtlara açık yazılmaz", async (context) => {
  const root = tempFolder(context);
  const workspace = openTempWorkspace(context, { root, mode: "gercek" });
  const topic = "gizli-konu-adi-4f8a1c";
  const channel = await workspace.outbound.addChannel({ kind: "ntfy", name: "Telefonum", address: topic });
  assert.equal(JSON.stringify([channel, workspace.outbound.channels()]).includes(topic), false);
  const { secret } = workspace.db.prepare("SELECT secret FROM channels").get();
  assert.equal(JSON.parse(await windowsSecrets.reveal(secret)).address, topic);
  await assert.rejects(windowsSecrets.reveal(Buffer.from("bozuk").toString("base64")), refuses(409));
  await workspace.close();
  assert.equal(readFileSync(join(root, "ai-office.db")).includes(topic), false);
});
