import assert from "node:assert/strict";
import test from "node:test";
import { openServer, until } from "./helpers.js";
import { gathering, route, standPoint, seats } from "../src/web/office3d/places.ts";
import { parcels } from "../src/web/office3d/outskirts.ts";
import { searchPublic } from "../src/server/projects/research.ts";
const base = "/api/projects/genel";
test("Mahalle dört yönde yolun dışında kalır ve toplantı yerleri benzersizdir", () => {
  const lots = parcels();
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      assert.ok(lots.some((i) => i.x * x > 26 && i.z * z > 19 && i.type !== 2));
      assert.ok(lots.some((i) => i.x * x > 26 && i.z * z > 19 && i.type === 2));
    }
  assert.ok(lots.every((l) => Math.abs(Math.abs(l.z) - 14.11) > (l.type === 2 ? 2.9 : 6.3)));
  assert.equal(new Set(gathering.map((s) => s.at.join(" "))).size, 30);
  for (const s of gathering) {
    assert.ok(s.at[0] > 11.2 && s.at[0] < 15.4 && s.at[1] > 10.2 && s.at[1] < 16.2);
    assert.deepEqual(route(standPoint(seats[0]), standPoint(s)).at(-1), standPoint(s));
  }
});
test("Genel toplantının konuşmaları ve göstergeleri projede kalır", async (t) => {
  const { workspace, call } = openServer(t);
  await workspace.start();
  const other = "/api/projects/" + workspace.projects.create({ name: "Başka proje" }).id;
  const room = (await call("POST", base + "/rooms/assembly", { title: "Yol haritası" })).json();
  assert.ok(room.id);
  const url = base + "/rooms/" + room.id;
  const task = (
    await call("POST", url + "/rounds", { version: 1, question: "Kiminle ilerleyelim?", vote: false })
  ).json();
  await until(() => workspace.views.getTask("genel", task.id).status === "completed");
  const history = (await call("GET", base + "/rooms/history?q=" + encodeURIComponent("HEDEFİ NETLEŞTİRELİM"))).json();
  assert.equal(history.items.length, 1);
  assert.deepEqual(history.items[0].steps.map((s) => s.agent), ["genel-mudur", "proje-yoneticisi"]);
  assert.deepEqual((await call("GET", other + "/rooms/history")).json().items, []);
  const data = (await call("GET", base + "/insights")).json();
  assert.equal(data.rounds, 1);
  assert.equal(
    data.usage.reduce((n, r) => n + r.calls, 0),
    2,
  );
  assert.equal((await call("GET", other + "/insights")).json().performance.length, 0);
});
test("Görüşme odası bekleyen turda boş kalır, konuşma yürürken dolar", async (t) => {
  let release;
  const adapter = { name: "demo", model: "sahte", run: () => new Promise((resolve) => {
    release = () => resolve({ status: "completed", data: { ozet: "Görüş" }, detail: null, usage: null, durationMs: 0, retryable: false, closed: true });
  }) };
  let open = false;
  const { workspace, call } = openServer(t, "demo", { adapterFor: () => (open ? adapter : null) });
  await workspace.start();
  const { id } = (await call("POST", base + "/rooms/assembly", { title: "Plan" })).json();
  const room = async () => (await call("GET", base + "/rooms")).json().find((item) => item.id === id);
  assert.deepEqual([(await room()).active, (await room()).live], [false, false]);
  const task = (await call("POST", base + "/rooms/" + id + "/rounds", { version: 1, question: "Logo rengi?", vote: false })).json().id;
  assert.deepEqual([(await room()).active, (await room()).live], [true, false]);
  open = true;
  workspace.engine.clearStop();
  await until(() => release);
  assert.equal((await room()).live, true);
  // Konuşmacılar arasındaki kısa sırada da ekip dağılmaz.
  open = false;
  release();
  await until(() => workspace.views.getTask("genel", task).steps[0].status === "completed");
  assert.equal((await room()).live, true);
  await call("POST", base + "/tasks/" + task + "/cancel");
  assert.equal((await room()).live, false);
});
test("Araştırma izni, sabit kaynak ve yanıt denetimi", async (t) => {
  const { call } = openServer(t);
  const ask = (body) => call("POST", base + "/research", body);
  const input = { query: "Yerel test", source: "tr", confirmed: true };
  assert.equal((await ask({ ...input, confirmed: false })).statusCode, 400);
  assert.equal((await ask({ ...input, source: "başka" })).statusCode, 400);
  assert.equal((await ask(input)).json()[0].url, "https://example.org/");
  const results = await searchPublic("tr", "bilgi & soru", async (url, opts) => {
    assert.equal(url.origin, "https://tr.wikipedia.org");
    assert.equal(url.searchParams.get("q"), "bilgi & soru");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.credentials, "omit");
    return Response.json({ pages: [{ title: "İl", key: "İl", excerpt: "<span>Bir</span> yer" }, { key: null }] });
  });
  assert.deepEqual(results, [{ title: "İl", url: "https://tr.wikipedia.org/wiki/%C4%B0l", summary: "Bir yer" }]);
  const papers = await searchPublic("crossref", "test", async () =>
    Response.json({ message: { items: [{ title: ["Başlık"], DOI: "10.1234/test", publisher: "Yayın" }] } }),
  );
  assert.equal(papers[0].url, "https://doi.org/10.1234/test");
  await assert.rejects(
    () => searchPublic("en", "test", async () => Response.json({ pages: ["x".repeat(360000)] })),
    /yanıt vermedi/,
  );
});
