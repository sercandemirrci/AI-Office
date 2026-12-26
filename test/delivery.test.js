import assert from "node:assert/strict";
import test from "node:test";
import { formatTextTool, runLocalTool } from "../src/server/tasks/local-tool.ts";
import { deliveryParts } from "../src/server/projects/delivery.ts";
import { unzipSync } from "fflate";
import { openServer, until } from "./helpers.js";

test("Bütün roller için metin araçları Türkçe metni ve JSON verisini işler", () => {
  assert.match(formatTextTool("metin-olc", "Çay hazır"), /Sözcük sayısı: 2/);
  assert.equal(formatTextTool("json-bicimle", '{"ürün":1}'), '{\n  "ürün": 1\n}');
  assert.throws(() => formatTextTool("json-bicimle", "{"));
});

test("Yerel araç sonsuz döngüyü keser ve yeni hesapta önceki durum kalmaz", async () => {
  const signal = new AbortController().signal;
  await assert.rejects(() => runLocalTool("while(true){}", "", signal));
  assert.equal(await runLocalTool("typeof require + ':' + typeof fetch", "", signal), "undefined:undefined");
});

test("Teslim dosyalarında göreli yollar, tekil adlar, JSON ve kapanış doğrulanır", () => {
  const block = (name, content) => "~~~dosya " + name + "\n" + content + "\n~~~";
  assert.deepEqual(deliveryParts(block("src/a.json", "{}")), [{ path: "src/a.json", content: "{}\n" }]);
  for (const invalid of ["../a", "C:/a", "x/con.txt", "x/..", "/x", "x\\y"])
    assert.throws(() => deliveryParts(block(invalid, "a")));
  assert.throws(() => deliveryParts(block("x.json", "{")));
  assert.throws(() => deliveryParts("~~~dosya a.txt\nyarım"));
  assert.throws(() => deliveryParts(block("a", "x") + "\n" + block("A", "y")));
});

test("ZIP yalnızca seçilen projenin dosyalarını ve kabul edilen işlerini taşır", async context => {
  const { workspace: w, call } = openServer(context);
  const project = w.projects.create({ name: "Teslim" });
  w.files.add({ projectId: "genel", name: "gizli.txt", content: "Başka proje", kind: "belge" });
  w.files.add({ projectId: project.id, name: "özet.txt", content: "Sürüm 1", kind: "belge" });
  w.files.add({ projectId: project.id, name: "özet.txt", content: "Sürüm 2", kind: "belge" });
  await w.start();
  const taskId = w.engine.createTask({ projectId: project.id, request: "Özet", agentId: "is-analisti" });
  await until(() => w.views.getTask(project.id, taskId).status === "completed");
  const response = await call("GET", "/api/projects/" + project.id + "/delivery.zip");
  assert.equal(response.statusCode, 200);
  const entries = unzipSync(response.rawPayload);
  assert.equal(Buffer.from(entries["teslim/özet.txt"]).toString(), "Sürüm 2");
  assert.ok(Object.keys(entries).some(k => k.startsWith("arsiv/") && k.endsWith("/özet.txt")));
  assert.ok(entries["gorevler/" + taskId + "/sonuc.txt"]);
  assert.ok(!Object.keys(entries).some(k => k.includes("gizli")));
});

test("Arşivlenen rapor onayla silinir ve yeniden üretimi engelleyen kayıt saklanır", async context => {
  const { workspace: w, call } = openServer(context);
  await w.start();
  const id = w.engine.createTask({ request: "Deneme", agentId: "is-analisti" });
  const file = await until(() => w.files.list("genel").find(item => item.taskId === id));
  const path = "/api/projects/genel/files/" + file.id;
  assert.equal((await call("POST", path + "/delete-request")).statusCode, 409);
  w.files.setStatus("genel", file.id, "archived");
  const request = (await call("POST", path + "/delete-request")).json();
  const source = w.db.prepare("SELECT source_key FROM artifacts WHERE id=?").get(file.id).source_key;
  await w.approvals.approve(request.id, request.digest);
  assert.throws(() => w.files.get("genel", file.id));
  assert.ok(w.files.has(source));
});

test("Görev ve proje silme işlemleri ayrı ve hedefe özgü onay gerektirir", async context => {
  const { workspace: w, call } = openServer(context);
  const p = w.projects.create({ name: "Geçici" });
  const base = "/api/projects/" + p.id;
  await w.start();
  const id = w.engine.createTask({ projectId: p.id, request: "İş", agentId: "is-analisti" });
  await until(() => w.views.getTask(p.id, id).status === "completed");
  assert.equal((await call("POST", "/api/projects/genel/tasks/" + id + "/delete-request")).statusCode, 404);
  const task = (await call("POST", base + "/tasks/" + id + "/delete-request")).json();
  assert.equal(w.views.getTask(p.id, id).status, "completed");
  await w.approvals.approve(task.id, task.digest);
  assert.throws(() => w.views.getTask(p.id, id));
  assert.ok(w.files.list(p.id).length);
  w.projects.update(p.id, { status: "archived" });
  const project = (await call("POST", base + "/delete-request")).json();
  await w.approvals.approve(project.id, project.digest);
  assert.throws(() => w.projects.get(p.id));
  assert.equal(w.projects.get("genel").id, "genel");
  assert.deepEqual(w.db.prepare("PRAGMA foreign_key_check").all(), []);
});
