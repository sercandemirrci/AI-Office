import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
import test from "node:test";
import { createBlender, findBlender } from "../src/server/local/blender.ts";
import { readScene } from "../src/server/local/scene.ts";
import { binaryType, createMcpClient } from "../src/server/mcp/client.ts";
import { presets } from "../src/server/mcp/presets.ts";
import { commonRules, reviewRules, roles } from "../src/server/office/catalog.ts";
import { openDatabase, schemaVersion } from "../src/server/office/database.ts";
import { playbooks, specialists, wasStandard } from "../src/server/office/playbooks.ts";
import { compactSchema } from "../src/server/office/prompt.ts";
import { openServer, tempFile, tempFolder } from "./helpers.js";

const plainSecrets = { protect: async (text) => Buffer.from(text).toString("base64"), reveal: async (value) => Buffer.from(value, "base64").toString() };
const cube = { title: "Küp", objects: [{ name: "Küp", type: "box", size: [1, 1, 1], location: [0, 0, 0.5], bevel: 0.02, material: "Ahşap" }], materials: [{ name: "Ahşap", color: "#9a6236" }] };

test("Sahne tarifi yalnızca bilinen alan ve sınırlarla kabul edilir", () => {
  const scene = readScene(cube);
  assert.deepEqual([scene.quality, scene.lighting, scene.width, scene.objects[0].size], ["draft", "studio", 1_280, [1, 1, 1]]);
  const object = (change) => ({ ...cube, objects: [{ ...cube.objects[0], ...change }] });
  for (const [input, pattern] of [
    [null, /nesne/], [{ ...cube, objects: [] }, /en az bir parça/], [{ ...cube, script: "import os" }, /script adlı bir alan yok/],
    [object({ type: "monkey" }), /type/], [object({ size: [1, 1] }), /3 sayılık/], [object({ size: [0, 1, 1] }), /sıfırdan büyük/], [object({ location: [NaN, 0, 0] }), /location/],
    [object({ material: "Yok" }), /tanımlı değil/], [object({ cut: ["Küp"] }), /kesen/], [object({ type: "extrude", points: [[0, 0], [1, 1]] }), /en az 3 köşe/],
    [object({ type: "lathe", points: [[-1, 0], [1, 1]] }), /eksi olamaz/], [object({ repeat: { count: 500 }, around: { count: 500 } }), /en çok 2000/],
    [object({ python: "x" }), /python adlı/], [{ ...cube, objects: [cube.objects[0], cube.objects[0]] }, /yineleniyor/],
    [{ ...cube, materials: [{ name: "Ahşap", color: "url(x)" }] }, /color/], [{ ...cube, width: 9_000 }, /width/],
  ]) assert.throws(() => readScene(input), pattern);
});

test("Blender yoksa veya imzası geçersizse çalıştırılmaz", async (context) => {
  const root = tempFolder(context);
  await assert.rejects(createBlender(root, { find: () => null }).list({}), /bulunamadı/);
  await assert.rejects(createBlender(root, { find: () => process.execPath }).call({}, "render_scene", cube), /imzası doğrulanamadı/);
  assert.equal(findBlender({}), null);
});

test("Kurulu Blender tarifi görüntü, GLB ve .blend dosyasına çevirir", { skip: !findBlender() && "Blender kurulu değil" }, async (context) => {
  const root = tempFolder(context);
  const blender = createBlender(root);
  const result = await blender.call({}, "render_scene", { ...cube, width: 256, height: 256 });
  assert.deepEqual(result.images.map((item) => [item.extension, binaryType(item.data)]), [["png", "png"], ["glb", "glb"], ["blend", "blend"]]);
  assert.match(result.text, /1 parça/);
  assert.match(result.text, /Ölçü \(x, y, z\): 1(\.0)? × 1(\.0)? × 1(\.0)? m\. Sınırlar: .*, -?0(\.0)? ile /);
  // Geçici klasör kalmaz, durdurulan istek Blender'ı başlatmaz.
  assert.deepEqual(readdirSync(join(root, "blender")), []);
  await assert.rejects(blender.call({}, "render_scene", cube, AbortSignal.abort()), /durduruldu/);
});

// Giriş, kayıt ve belirteç uçları ile korumalı bir MCP sunucusu. Yenileme belirteci tek kullanımlıktır.
async function accountServer(context) {
  const state = { access: "a1", refresh: "r1", turn: 1, registered: [], tokens: [], challenge: "", revoked: 0, dead: false };
  const server = http.createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += part;
    const base = `http://127.0.0.1:${server.address().port}`;
    const send = (status, value, headers = {}) => response.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(value));
    const path = new URL(request.url, base).pathname;
    if (path === "/mcp") {
      if (request.headers.authorization !== `Bearer ${state.access}`) return send(401, {}, { "www-authenticate": `Bearer resource_metadata="${base}/kaynak"` });
      const message = JSON.parse(body);
      if (message.id === undefined) return response.writeHead(202).end();
      return send(200, { jsonrpc: "2.0", id: message.id, result: message.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "x", version: "1" } }
        : { tools: [{ name: "oku", description: "Okur", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } }] } });
    }
    if (path === "/kaynak") return send(200, { resource: `${base}/mcp`, authorization_servers: [base], scopes_supported: ["okuma"] });
    if (path === "/.well-known/oauth-authorization-server") return send(200, {
      issuer: state.issuer ?? base, authorization_endpoint: `${base}/giris`, token_endpoint: `${base}/belirtec`, registration_endpoint: `${base}/kayit`, revocation_endpoint: `${base}/iptal`,
      code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"], authorization_response_iss_parameter_supported: true,
    });
    if (path === "/kayit") { state.registered.push(JSON.parse(body)); return send(201, { client_id: "istemci" }); }
    if (path === "/iptal") { state.revoked += 1; return send(200, {}); }
    if (path === "/belirtec") {
      const form = new URLSearchParams(body);
      state.tokens.push(form.get("grant_type"));
      const valid = form.get("grant_type") === "authorization_code"
        ? form.get("code") === "kod" && createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url") === state.challenge
        : form.get("refresh_token") === state.refresh && !state.dead;
      if (!valid) return send(400, { error: "invalid_grant" });
      if (form.get("grant_type") === "refresh_token") { state.turn += 1; state.access = `a${state.turn}`; state.refresh = `r${state.turn}`; }
      return send(200, { access_token: state.access, refresh_token: state.refresh, token_type: "Bearer", expires_in: 3_600 });
    }
    return send(404, {});
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  context.after(() => { server.closeAllConnections(); server.close(); });
  return { state, base: `http://127.0.0.1:${server.address().port}` };
}

test("Hesapla giriş uçtan uca çalışır, oturum yenilenir ve biten oturum yeniden giriş ister", async (context) => {
  const { state, base } = await accountServer(context);
  const { call, bare, workspace } = openServer(context, "gercek", { mcp: createMcpClient(), secrets: plainSecrets });
  const url = `${base}/mcp`;
  const login = async (body = { name: "Hesabım", url, free: true }) => {
    const response = await call("POST", "/api/mcp/login", body);
    assert.equal(response.statusCode, 200, response.body);
    const address = new URL(response.json().address);
    state.challenge = address.searchParams.get("code_challenge");
    return address.searchParams;
  };
  const back = (fields) => bare("GET", `/baglanti/donus?${new URLSearchParams(fields)}`);
  const params = await login();
  assert.deepEqual(["response_type", "code_challenge_method", "resource", "scope", "client_id"].map((name) => params.get(name)), ["code", "S256", url, "okuma", "istemci"]);
  assert.deepEqual(state.registered[0].redirect_uris, [params.get("redirect_uri")]);
  assert.match(params.get("redirect_uri"), /^http:\/\/127\.0\.0\.1:\d+\/baglanti\/donus$/);
  // Kayıt kullanıcıyı veya projeyi tanıtmaz.
  assert.equal(state.registered[0].client_name, "Local MCP client");

  const good = (search) => ({ code: "kod", state: search.get("state"), iss: base });
  assert.equal((await back({ ...good(params), state: "uydurma" })).statusCode, 400);
  // Yanlış veya eksik kimlik girişi bitirmez ve state yeniden kullanılamaz.
  assert.equal((await back({ code: "kod", state: params.get("state") })).statusCode, 409);
  assert.equal((await back(good(params))).statusCode, 400);
  assert.equal(state.tokens.length, 0);
  const denied = await login();
  assert.match((await back({ error: "access_denied", state: denied.get("state"), iss: base })).body, /vazgeçtin/);
  const second = await login();
  const finished = await back(good(second));
  assert.equal(finished.statusCode, 200);
  assert.match(finished.body, /Hesabım bağlandı/);
  assert.equal((await back(good(second))).statusCode, 400);

  const connection = () => call("GET", "/api/mcp").then((response) => response.json().connections.find((item) => item.name === "Hesabım"));
  const { id, auth, needsLogin } = await connection();
  assert.deepEqual([auth, needsLogin], ["oturum", false]);
  const { body } = await call("GET", "/api/mcp");
  for (const secret of ["a1", "r1"]) assert.equal(body.includes(`"${secret}"`), false);

  // Sunucu belirteci erken geçersiz kılarsa oturum bir kez yenilenir, eşzamanlı istekler aynı yenilemeyi paylaşır.
  state.access = "degisti";
  const both = await Promise.all([call("POST", `/api/mcp/${id}/refresh`), call("POST", `/api/mcp/${id}/refresh`)]);
  assert.deepEqual(both.map((item) => item.statusCode), [200, 200]);
  assert.equal(state.tokens.filter((item) => item === "refresh_token").length, 1);

  assert.equal((await call("PUT", "/api/agents/seo-uzmani/tools", { tools: [{ connectionId: id, tool: "oku", mode: "otomatik" }] })).statusCode, 200);
  assert.equal(workspace.connections.offers("seo-uzmani").length, 1);
  state.access = "bitti";
  state.dead = true;
  assert.equal((await call("POST", `/api/mcp/${id}/refresh`)).statusCode, 409);
  assert.equal((await connection()).needsLogin, true);
  assert.deepEqual(workspace.connections.offers("seo-uzmani"), []);
  // Yeniden giriş aynı bağlantıyı ve ajanın aracını korur.
  state.dead = false;
  state.access = "a9";
  assert.equal((await back(good(await login({ connection: id })))).statusCode, 200);
  assert.equal((await connection()).id, id);
  assert.equal(workspace.connections.offers("seo-uzmani").length, 1);
  await call("DELETE", `/api/mcp/${id}`);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(state.revoked, 1);
});

test("Kimliği uyuşmayan giriş sunucusu ve giriş istemeyen adres reddedilir", async (context) => {
  const { state, base } = await accountServer(context);
  const { call } = openServer(context, "gercek", { mcp: createMcpClient(), secrets: plainSecrets });
  state.issuer = "https://baska.example";
  const response = await call("POST", "/api/mcp/login", { name: "x", url: `${base}/mcp`, free: true });
  assert.match(response.json().error, /kimliği doğrulanamadı/);
  assert.equal(state.registered.length, 0);
  assert.equal((await call("POST", "/api/mcp/login", { preset: "figma" })).statusCode, 409);
  assert.equal((await call("POST", "/api/mcp/login", { preset: "web-arama" })).statusCode, 409);
  const demo = openServer(context);
  assert.equal((await demo.call("POST", "/api/mcp/login", { preset: "canva" })).statusCode, 409);
});

test("Geçiş eski varsayılan promptları yeniler, kullanıcının yazdığını ve kaldırdığı bağlantıyı korur", (context) => {
  const file = tempFile(context);
  let db = openDatabase(file, "demo", 10);
  // Üç durum: ilk sürümden kalan, kullanıcının değiştirdiği ve kaldırılmış görsel bağlantısı.
  db.exec("UPDATE mcp_connections SET status = 'removed' WHERE id = 'gorsel'; DELETE FROM agent_tools WHERE connection_id = 'gorsel';");
  const write = (id, instruction) => {
    db.prepare(`INSERT INTO agent_versions (agent_id, version, name, department_id, expertise, instruction, provider, permissions, created_at, inference)
      SELECT agent_id, version + 100, name, department_id, expertise, ?, provider, permissions, created_at, inference FROM agent_versions WHERE agent_id = ? ORDER BY version DESC LIMIT 1`).run(instruction, id);
    db.prepare("UPDATE agents SET current_version = (SELECT MAX(version) FROM agent_versions WHERE agent_id = ?) WHERE id = ?").run(id, id);
  };
  write("seo-uzmani", "Benim talimatım.");
  write("qa-engineer", roles.find((item) => item.id === "qa-engineer").summary);
  db.close();
  db = openDatabase(file, "demo");
  context.after(() => db.isOpen && db.close());
  assert.equal(db.prepare("PRAGMA user_version").get().user_version, schemaVersion);
  const current = (id) => db.prepare("SELECT v.instruction FROM agents a JOIN agent_versions v ON v.agent_id = a.id AND v.version = a.current_version WHERE a.id = ?").get(id).instruction;
  assert.equal(current("seo-uzmani"), "Benim talimatım.");
  assert.equal(current("qa-engineer"), playbooks["qa-engineer"].instruction);
  assert.equal(db.prepare("SELECT status FROM mcp_connections WHERE id = 'gorsel'").get().status, "removed");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM agent_tools WHERE connection_id = 'gorsel'").get().n, 0);
  assert.equal(db.prepare("SELECT mode FROM agent_tools WHERE agent_id = 'grafik-tasarimci' AND connection_id = 'blender'").get().mode, "otomatik");
  db.close();
});

test("Her rolün promptu yöntem, ölçüt, örnek ve kontrol taşır", () => {
  const all = [...Object.entries(playbooks), ...specialists.map((item) => [item.name, item])];
  assert.equal(all.length, 28);
  for (const [name, { instruction, expertise }] of all) {
    for (const heading of ["Yöntem:", "Ustalık ölçütleri:", "Çıktı:", "Örnek:\nZayıf:", "Güçlü:", "Teslimden önce kontrol et:", "Sınır:"]) assert.ok(instruction.includes(heading), `${name}: ${heading}`);
    assert.ok(instruction.length >= 1_500 && instruction.length <= 4_000, `${name}: ${instruction.length}`);
    assert.ok(expertise.length <= 200);
    assert.equal(wasStandard(instruction), false);
  }
  assert.equal(new Set(all.map(([, item]) => item.instruction)).size, 28);
  assert.match(commonRules, /Verilmeyen olguyu uydurma/);
  assert.match(reviewRules, /Üslup tercihi .* ret nedeni değildir/);
});

test("Hazır araçların hepsi seçim ölçütü ve var olan ajanlar taşır", () => {
  const known = new Set([...roles.map((item) => item.id), ...specialists.map((item) => item.name)]);
  for (const preset of presets.filter((item) => !item.closed)) {
    assert.ok(preset.when.length > 40, preset.id);
    assert.ok(preset.agents.length > 0, preset.id);
    for (const agent of preset.agents) assert.ok(known.has(agent), `${preset.id}: ${agent}`);
  }
  assert.deepEqual(compactSchema({ $schema: "x", title: "T", type: "object", properties: { title: { type: "string", title: "y" }, model_info: {} } }), { type: "object", properties: { title: { type: "string" } } });
});
