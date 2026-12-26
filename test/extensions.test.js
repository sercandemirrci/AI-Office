import { documentFile, table, slides } from "../src/web/screens/exports.ts";
import { unzipSync, strFromU8 } from "fflate";
import assert from "node:assert/strict";
import test from "node:test";
import { writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { openServer, until, tempFolder } from "./helpers.js";

const base = "/api/projects/genel";
const members = ["frontend-developer", "backend-developer"];

test("Mentor incelemeyi üstlenir, gelişim proje ve sürüm sınırına uyar", async (t) => {
  const { call, workspace } = openServer(t);
  await workspace.start();
  const url = base + "/agents/" + members[0] + "/growth";
  const profile = { mentor: members[1], version: 0, style: "Öğretici ve örnekli" };
  assert.equal((await call("PUT", url, { ...profile, mentor: members[0] })).statusCode, 400);
  assert.equal((await call("PUT", url, profile)).json().version, 1);
  assert.equal((await call("PUT", url, profile)).statusCode, 409);
  const task = workspace.engine.createTask({ request: "Bileşenler", agentId: members[0], review: true });
  await until(() => workspace.views.getTask("genel", task).status === "completed");
  assert.equal(workspace.views.getTask("genel", task).steps[0].reviewerId, members[1]);
  const data = (await call("GET", url)).json();
  assert.equal(data.firstPass, 1);
  assert.equal(data.passed, 1);
});

test("Ekip turu gerçek bağımlılık zinciri kurar, oy ve pano korunur", async (t) => {
  const { call, workspace } = openServer(t, "demo", { demoDelayMs: 60 });
  await workspace.start();
  const url = base + "/rooms";
  const setup = { title: "Yol haritası", members, format: "Toplantı" };
  assert.equal((await call("POST", url, { ...setup, members: [members[0], members[0]] })).statusCode, 400);
  const id = (await call("POST", url, setup)).json().id;
  assert.ok(id);
  const room = url + "/" + id;
  const other = workspace.projects.create({ name: "İkinci" });
  assert.equal((await call("GET", "/api/projects/" + other.id + "/rooms/" + id)).statusCode, 404);
  const cards = ["Bildirim", "Rapor"].map((text) => ({ text, lane: 0, vote: false }));
  assert.equal((await call("PUT", room, { version: 1, cards })).json().version, 2);
  assert.equal((await call("PUT", room, { version: 1, cards })).statusCode, 409);
  const start = await call("POST", room + "/rounds", { question: "Hangisi?", vote: true, version: 2 });
  assert.equal(start.statusCode, 200, start.body);
  const task = start.json().id;
  assert.equal((await call("GET", room)).json().active, true);
  assert.equal(workspace.db.prepare("SELECT count(*) n FROM task_dependencies").get().n, 3);
  await until(() => workspace.views.getTask("genel", task).status === "completed");
  const done = (await call("GET", room)).json();
  assert.equal(done.active, false);
  assert.deepEqual(
    done.rounds[0].steps.map((s) => s.agent),
    [...members, "genel-mudur"],
  );
  assert.match(done.rounds[0].steps[1].output, /OY: 1/);
  assert.equal((await call("POST", base + "/tasks", { request: "sahte", round: [] })).statusCode, 400);
});

test("Stüdyo geçersiz dizini, çakışan sürümü reddeder ve Git geçmişini korur", async (t) => {
  const { call, workspace } = openServer(t);
  await workspace.start();
  const url = base + "/studio";
  const save = (path, version = 0) =>
    call("POST", url, { message: "Kayıt " + version, version, files: [{ path, content: "merhaba " + version }] });
  assert.equal((await save("../abc")).statusCode, 409);
  assert.equal((await save(".git/config")).statusCode, 409);
  const path = "kaynak/örnek.txt";
  assert.equal((await save(path)).json().version, 1);
  assert.equal((await save(path)).statusCode, 409);
  assert.equal((await save(path, 1)).json().version, 2);
  assert.equal((await call("GET", url + "/1")).json().files[0].content, "merhaba 0");
  const other = workspace.projects.create({ name: "Ayrı" });
  assert.equal((await call("GET", "/api/projects/" + other.id + "/studio/1")).statusCode, 404);
  assert.equal((await call("POST", url + "/test", { code: "String(6 * 7)" })).json().output, "42");
  const send = (id) => call("POST", url + "/task", { id, index: 0, version: 1, note: "Gözden geçir" });
  assert.equal((await send("genel-mudur")).statusCode, 403);
  const agentTask = (await send("frontend-developer")).json();
  assert.match(workspace.views.getTask("genel", agentTask.id).request, /merhaba 0/);
  const cwd = tempFolder(t);
  const bundle = await call("GET", url + "/git.bundle");
  assert.equal(bundle.statusCode, 200);
  writeFileSync(join(cwd, "test.bundle"), bundle.rawPayload);
  const git = (...args) => spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  if (git("--version").error?.code === "ENOENT") {
    t.diagnostic("Git yok, klon kontrolü atlandı.");
    return;
  }
  const clone = git("clone", "--bare", "test.bundle", "kontrol");
  assert.equal(clone.status, 0, clone.stderr);
  assert.equal(git("-C", "kontrol", "fsck", "--strict").status, 0);
  assert.equal(git("-C", "kontrol", "show", "HEAD~1:" + path).stdout, "merhaba 0");
  assert.equal(git("-C", "kontrol", "show", "HEAD:" + path).stdout, "merhaba 1");
});

test("Belge, sunum ve Excel metinleri veri olarak kalır", () => {
  const text = 'Ay;Başlık\nOcak;"A;B"\nMart;=2+3';
  assert.deepEqual(table(text), [
    ["Ay", "Başlık"],
    ["Ocak", "A;B"],
    ["Mart", "=2+3"],
  ]);
  const doc = unzipSync(documentFile("<b>Örnek & içerik</b>", false));
  const excel = unzipSync(documentFile(text, true));
  assert.match(strFromU8(doc["word/document.xml"]), /&lt;b&gt;Örnek &amp; içerik/);
  const sheet = strFromU8(excel["xl/worksheets/sheet1.xml"]);
  assert.ok(sheet.includes("=2+3") && !sheet.includes("<f>"));
  assert.ok(!slides("<script>başlık</script>").includes("<script>"));
});
