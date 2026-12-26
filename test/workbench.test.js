import { codexArgs, claudeArgs } from "../src/server/providers/clients.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { draftReader } from "../src/server/providers/draft.ts";
import { roles } from "../src/server/office/catalog.ts";
import { specialists } from "../src/server/office/playbooks.ts";
import { recommendationOf, recommendations } from "../src/server/office/recommend.ts";
import { openServer, until } from "./helpers.js";

test("Taslak okuyucu yalnızca rapor metnini gösterir, araç ve düşünme olaylarını atlar", () => {
  const messages = [];
  const claude = draftReader("claude", text => messages.push(text));
  const event = (type, fields = {}) => claude({ type: "stream_event", event: { index: 2, type, ...fields } });
  const delta = (partial_json) => event("content_block_delta", { delta: { type: "input_json_delta", partial_json } });
  event("content_block_start", { content_block: { type: "thinking" } });
  delta('{"ozet":"gizli"}');
  event("content_block_start", { content_block: { type: "tool_use", name: "StructuredOutput" } });
  delta('{"ozet":"<h1>Çay\\n');
  delta('hazır</h1>","arac":"kod"}');
  event("content_block_stop");
  const codex = draftReader("codex", text => messages.push(text));
  codex({ type: "item.updated", item: { type: "reasoning", text: '{"ozet":"gizli"}' } });
  codex({ type: "item.updated", item: { type: "agent_message", text: '{"ozet":"<main>' } });
  codex({ type: "item.completed", item: { type: "agent_message", text: '{"ozet":"<main>Bitirdi</main>","arac":null}' } });
  assert.equal(messages[0], "<h1>Çay\n");
  assert.deepEqual(messages.slice(-3), ["<h1>Çay\nhazır</h1>", "<main>", "<main>Bitirdi</main>"]);
  assert.ok(messages.every(text => !/gizli|kod/.test(text)));
});

test("Toplu sağlayıcı değişimi sürümlüdür, arşivi ve yetkileri korur", async context => {
  const { call, workspace: { office } } = openServer(context);
  office.setAgentStatus("is-analisti", "archived");
  const before = office.listAgents();
  const update = provider => call("PUT", "/api/agents/provider", { provider });
  assert.equal((await update("ucretli")).statusCode, 400);
  assert.ok((await update("codex")).json().changed > 0);
  assert.equal((await update("codex")).json().changed, 0);
  for (const item of before) {
    const now = office.getAgent(item.id);
    if (item.status === "archived") assert.deepEqual(now, item);
    else {
      assert.equal(now.provider, "codex");
      assert.equal(now.version, item.version + Number(item.provider !== "codex"));
      assert.deepEqual(now.permissions, item.permissions);
    }
  }
  assert.ok((await update("claude")).json().changed > 0);
  assert.ok(office.listAgents().every(a => a.provider === "claude"));
});

test("Önerilen sağlayıcı her role uygulanır, kendi rolüne ve uygun ayara dokunmaz", async context => {
  const { call, workspace: { office } } = openServer(context);
  for (const role of [...roles, ...specialists]) assert.equal(recommendationOf({ id: role.id ?? "x", name: role.name })?.provider, role.provider, role.name);
  assert.equal(Object.keys(recommendations).length, roles.length + specialists.length);
  const own = office.createAgent({ name: "Hukukçu", departmentId: "yonetim", expertise: "Hukuk", instruction: "İncele.", provider: "codex" });
  office.createAgent({ name: "oyun tasarımcısı", departmentId: "tasarim", expertise: "Oyun", instruction: "Tasarla.", provider: "codex" });
  office.setAgentStatus("is-analisti", "archived");
  const { version } = office.getAgent("backend-developer");
  office.updateAgent("backend-developer", version, { inference: { model: "auto", effort: "high" } });
  office.updateAgent("icerik-ureticisi", office.getAgent("icerik-ureticisi").version, { provider: "codex" });
  const archived = office.getAgent("is-analisti");
  const apply = () => call("PUT", "/api/agents/provider/recommended");
  assert.equal((await apply()).json().changed, 2);
  assert.equal((await apply()).json().changed, 0);
  assert.deepEqual(office.getAgent(own.id), own);
  assert.deepEqual(office.getAgent("is-analisti"), archived);
  assert.equal(office.getAgent("backend-developer").inference.effort, "high");
  assert.deepEqual([office.getAgent("icerik-ureticisi").provider, office.getAgent("icerik-ureticisi").inference.model], ["claude", "haiku"]);
});

test("Canlı revizyon yalnızca kendi denemesini keser, geç sonucu reddeder ve asıl teslimi korur", async context => {
  const requests = [];
  const ok = (ozet) => ({ status: "completed", data: { ozet }, detail: null, usage: null, durationMs: 0, retryable: false, closed: true });
  const adapter = { name: "demo", model: "deneme", async run(request) {
    requests.push(request);
    if (requests.length > 1) return ok("Yeni teslim");
    request.onDraft("<h1>İlk taslak");
    await new Promise(resolve => request.signal.addEventListener("abort", resolve, { once: true }));
    request.onDraft("Geç taslak");
    return ok("Geç sonuç");
  } };
  const { workspace: w, call } = openServer(context, "demo", { adapterFor: () => adapter });
  await w.start();
  const id = w.engine.createTask({ request: "Bir sayfa", agentId: "frontend-developer" });
  const task = () => w.views.getTask("genel", id);
  const stepId = task().steps[0].id;
  const base = "/api/projects/genel/tasks/" + id;
  const path = base + "/draft/" + stepId;
  const other = w.projects.create({ name: "İkinci" }).id;
  const draft = (await call("GET", path)).json();
  assert.equal(draft.text, "<h1>İlk taslak");
  const revision = { mode: "live", stepId, runId: draft.runId, note: "Rengi değiştir", edited: "<h1>Düzenledim</h1>", requestKey: "deneme" };
  assert.equal((await call("GET", path.replace("genel", other))).statusCode, 404);
  assert.equal((await call("POST", base.replace("genel", other) + "/revise", revision)).statusCode, 404);
  assert.equal((await call("POST", base + "/revise", { ...revision, runId: "eski" })).statusCode, 409);
  assert.equal((await call("POST", base + "/revise", revision)).statusCode, 202);
  await until(() => task().status === "completed");
  assert.equal(requests[0].signal.aborted, true);
  assert.match(requests[1].task, /Düzenledim/);
  assert.match(requests[1].task, /Rengi değiştir/);
  assert.equal(task().steps[0].output, "Yeni teslim");
  assert.equal((await call("GET", path)).json().text, null);
  assert.equal((await call("POST", base + "/revise", revision)).statusCode, 409);
  const next = { ...revision, runId: task().runs.at(-1).id, requestKey: "ikinci" };
  assert.equal((await call("POST", base + "/revise", next)).statusCode, 409);
  next.mode = "copy";
  const retry = async () => (await call("POST", base + "/revise", next)).json().id;
  const newId = await retry();
  assert.ok(newId && newId !== id);
  assert.equal(await retry(), newId);
  assert.equal(requests.length, 3);
  assert.equal(task().steps[0].output, "Yeni teslim");
});

test("Revizyon talimatı kalite kontrolünde ve ret sonrasındaki düzeltmede korunur", async context => {
  const runs = [];
  const adapter = { name: "demo", model: "örnek", async run(request) {
    runs.push(request);
    const data = request.output === "review"
      ? { karar: request.attempt === 1 ? "ret" : "kabul", gerekce: "Renkler okunaklı olmalı." }
      : { ozet: "<main>Örnek</main>" };
    return { status: "completed", data, detail: null, usage: null, durationMs: 1, retryable: false, closed: true };
  } };
  const { workspace: w } = openServer(context, "demo", { adapterFor: () => adapter });
  await w.start();
  const id = w.engine.createTask({ agentId: "frontend-developer", request: "Başlangıç", review: true });
  const task = await until(() => {
    const item = w.views.getTask("genel", id);
    return item.status === "completed" && item;
  });
  runs.length = 0;
  const copy = w.engine.revise("genel", id, {
    mode: "copy", stepId: task.steps[0].id, runId: task.runs.at(-1).id, note: "Başlığı mavi yap", requestKey: "renk",
  });
  await until(() => w.views.getTask("genel", copy).status === "completed");
  assert.deepEqual(runs.map(run => run.output), ["report", "review", "report", "review"]);
  assert.ok(runs.every(run => run.task.includes("Başlığı mavi yap")));
  assert.match(runs[2].task, /Renkler okunaklı/);
});

test("Model ve efor yalnız seçilen sağlayıcıya uygulanır, kaydedilir ve istemciye iletilir", async context => {
  const requests = [];
  const adapter = {name:"demo",model:"örnek",async run(request) {
    requests.push(request);
    return {status:"completed",data:{ozet:"Teslim"},detail:null,usage:null,durationMs:0,retryable:false,closed:true};
  }};
  const {workspace:w,call} = openServer(context,"demo",{adapterFor:()=>adapter});
  await w.start();
  const before = w.office.listAgents();
  const inference = {model:"gpt-6.2-sol",effort:"high"};
  const update = values=>call("PUT","/api/agents/provider",{provider:"codex",onlyCurrent:true,inference:values});
  assert.equal((await update({model:"opus",effort:"high"})).statusCode,400);
  assert.equal((await update({model:"--config",effort:"low"})).statusCode,400);
  assert.equal((await update({...inference,effort:"max"})).statusCode,400);
  assert.deepEqual(w.office.listAgents(),before);
  assert.equal((await update(inference)).json().changed,before.filter(a=>a.provider==="codex").length);
  assert.equal((await update(inference)).json().changed,0);
  for (const a of before) {
    const now=w.office.getAgent(a.id);
    if (a.provider==="claude")assert.deepEqual(now,a);
    else {
      assert.deepEqual(now.inference,inference);
      assert.deepEqual(w.office.listVersions(a.id)[1].inference,{model:"auto",effort:"low"});
    }
  }
  w.engine.createTask({agentId:"frontend-developer",request:"Bir arayüz hazırla"});
  await until(()=>requests.length>0);
  assert.deepEqual(requests[0].inference,inference);
  const codex=codexArgs("schema",requests[0].inference);
  assert.equal(codex[codex.indexOf("--model")+1],inference.model);
  assert.equal(codex[codex.indexOf("--effort")+1],"high");
  assert.ok(!codexArgs("schema").includes("--model"));
  assert.ok(!claudeArgs({}).includes("--effort"));
  const claude=claudeArgs({},{model:"sonnet",effort:"medium"});
  assert.equal(claude[claude.indexOf("--model")+1],"sonnet");
  assert.equal(claude[claude.indexOf("--effort")+1],"medium");
  assert.throws(()=>claudeArgs({},inference));
});
