import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";
import { InstancedMesh, Matrix4, OrthographicCamera, Vector3 } from "three";
import { groundLevel, moveCars, readDistrict, streetPlane } from "../src/web/office3d/neighborhood.ts";
import { OfficeView } from "../src/web/office3d/view.ts";
import { deliveryWindowMs } from "../src/server/tasks/report.ts";
import { Breaks } from "../src/web/office3d/breaks.ts";
import { arrange, pipSize, tagHeight } from "../src/web/office3d/labels.ts";
import layout from "../src/web/office3d/layout.json" with { type: "json" };
import { aimOf, assignDesks, lookOf, rooms, route, seatOf, seats, size, spots, standPoint } from "../src/web/office3d/places.ts";
import { openServer, openTempWorkspace, until } from "./helpers.js";

const assets = new URL("../src/web/office3d/assets/", import.meta.url);
const readJson = (name) => JSON.parse(readFileSync(new URL(name, assets), "utf8"));
const staffOf = (context) => openTempWorkspace(context).office.listAgents();

test("Kamera dört köşede de dikdörtgen kaideyi dengeli gösterir ve kırpmaz", () => {
  const view = new OfficeView();
  view.reduced = true;
  for (const [w, h] of [[1280, 640], [660, 700], [340, 380]]) {
    const camera = new OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2);
    view.resize(w, h);
    for (let side = 0; side < 4; side++) {
      view.update(camera, 0.1);
      const [a, b, c, d] = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, z]) => {
        const p = new Vector3(x ? size[0] + 1.76 : -1.76, -0.55, z ? size[1] + 1.76 : -1.76).project(camera);
        assert.ok(Math.abs(p.x) < 1 && Math.abs(p.y) < 1);
        return new Vector3(p.x * w, p.y * h, 0);
      });
      assert.ok(Math.abs(a.distanceTo(b) - c.distanceTo(d)) < 0.001);
      assert.ok(Math.abs(a.distanceTo(d) - b.distanceTo(c)) < 0.001);
      assert.ok(Math.abs(a.distanceTo(b) - a.distanceTo(d)) < 0.001);
      assert.ok(Math.min(Math.abs(a.x - c.x), Math.abs(b.x - d.x)) < 0.001);
      assert.ok(Math.min(Math.abs(a.y - c.y), Math.abs(b.y - d.y)) < 0.001);
      assert.ok(Math.abs(a.x - b.x) > 1 && Math.abs(a.y - b.y) > 1);
      assert.ok(Math.abs(a.x + c.x) < 0.001);
      assert.ok(Math.abs(a.y + c.y - b.y - d.y) < 0.001);
      view.turnSide(1);
    }
  }
});

test("Çevre modeli hafif kalır ve en alçak bakışta bile ofisin içini örtmez", () => {
  const { block: building, vehicle } = readDistrict(readFileSync(new URL("cevre.bin", assets)));
  for (const evening of [false, true]) {
    const block = building(evening);
    const cars = new InstancedMesh(vehicle(evening), undefined, 4);
    const lights = new InstancedMesh(undefined, undefined, 4);
    const points = block.getAttribute("position");
    // Çevre, dört araç, yol ve farlar. İndeksli yüzleri say.
    const plane = streetPlane();
    assert.ok((block.index.count + cars.count * cars.geometry.index.count + plane.index.count) / 3 + 8 < 80_000);
    assert.ok(plane.attributes.uv.array.every(n => n >= 0 && n <= 1));
    assert.equal(points.count, block.getAttribute("color").count);
    assert.notDeepEqual(block.getAttribute("color").array.slice(0, 100), building(!evening).getAttribute("color").array.slice(0, 100));
    // Her yönde en kısa uzaklık, binanın dikdörtgen tabanına olan uzaklıktır.
    const rising = Math.tan(24 * Math.PI / 180);
    for (let i = 0; i < points.count; i++) {
      const dx = Math.max(0, Math.abs(points.getX(i)) - size[0] / 2);
      const dz = Math.max(0, Math.abs(points.getZ(i)) - size[1] / 2);
      assert.ok(groundLevel + points.getY(i) <= rising * Math.hypot(dx, dz));
    }
    const matrix = new Matrix4();
    for (const time of [0, 1, 15, 60, 240]) {
      moveCars(cars, time, lights, evening);
      assert.deepEqual(cars.instanceMatrix.array, lights.instanceMatrix.array);
      for (let i = 0; i < cars.count; i++) {
        cars.getMatrixAt(i, matrix);
        const { x, z } = new Vector3().setFromMatrixPosition(matrix);
        assert.ok(Math.abs(x) <= 54 && Math.abs(z) > size[1] / 2 + 3);
      }
    }
  }
});

test("Her rolün kendi odasında ayrı masası vardır", (context) => {
  const agents = staffOf(context);
  const desks = assignDesks(agents);
  assert.equal(agents.length, 20);
  assert.equal(new Set(desks.values()).size, 20);
  for (const agent of agents) {
    const seat = seatOf(desks.get(agent.id));
    assert.equal(seat.agent, agent.id);
    assert.equal(seat.room, agent.id === "genel-mudur" ? "mudur" : agent.departmentId, agent.id);
  }
});

test("Yeni, taşınan ve arşivlenen ajan masası çakışmadan yerleşir, yer kalmazsa masasız kalır", (context) => {
  const agents = staffOf(context);
  const one = agents.find((agent) => agent.id === "seo-uzmani");
  const add = (id, departmentId, status = "active") => ({ ...one, id, departmentId, status });
  const moved = agents.map((agent) => (agent.id === "seo-uzmani" ? { ...agent, departmentId: "yazilim" } : agent));
  const desks = assignDesks([...moved, add("yeni", "tasarim"), add("baska-oda", "yeni-departman"), add("eski", "tasarim", "archived")]);
  assert.equal(seatOf(desks.get("seo-uzmani")).room, "yazilim");
  assert.equal(seatOf(desks.get("yeni")).room, "tasarim");
  assert.equal(seatOf(desks.get("baska-oda")).room, "ortak");
  assert.equal(desks.has("eski"), false);
  assert.equal(new Set(desks.values()).size, desks.size);

  const crowd = assignDesks([...agents, ...Array.from({ length: 30 }, (_, i) => add(`ek-${i}`, "yazilim"))]);
  assert.equal(crowd.size, seats.filter((seat) => !seat.meeting).length);
  assert.equal(new Set(crowd.values()).size, crowd.size);
});

const desks = seats.filter((seat) => !seat.meeting);

function checkWalk(from, to) {
  const roomAt = ([x, z]) => rooms.find(({ area }) => x >= area[0] && x < area[2] && z >= area[1] && z < area[3])?.id;
  // Masanın kapladığı alan, oturan kişinin önünde
  const onDesk = ([x, z], seat) => {
    const a = (seat.face * Math.PI) / 180;
    const [dx, dz] = [x - seat.at[0], z - seat.at[1]];
    const ahead = dx * Math.sin(a) + dz * Math.cos(a);
    const side = dx * Math.cos(a) - dz * Math.sin(a);
    return ahead > 0.3 && ahead < 1.1 && Math.abs(side) < 0.72;
  };
  const path = route(standPoint(from), standPoint(to));
  assert.ok(path.length >= 1, `${from.id} - ${to.id}`);
  assert.deepEqual(path.at(-1).map((v) => v.toFixed(3)), standPoint(to).map((v) => v.toFixed(3)));
  for (let i = 1; i < path.length; i += 1) {
    const [a, b] = [path[i - 1], path[i]];
    let before = roomAt(a);
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1);
    for (let k = 0; k <= steps; k += 1) {
      const point = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
      assert.ok(point[0] > 0 && point[0] < size[0] && point[1] > 0 && point[1] < size[1]);
      const hit = desks.find((seat) => onDesk(point, seat));
      assert.equal(hit?.id, undefined, `${from.id} - ${to.id}: ${point}`);
      const now = roomAt(point);
      // Odadan odaya yalnızca kapı boşluğundan geçilir.
      if (now !== before) assert.ok(layout.doors.some((door) => Math.abs(door.at - point[1]) < 0.11 && Math.abs(door.center - point[0]) < 0.35), `${before} - ${now}: ${point}`);
      before = now;
    }
  }
}

test("Yürüyüş yolu her koltuktan her toplantı koltuğuna ulaşır, masadan ve duvardan geçmez", () => {
  for (const from of desks) for (const to of seats.filter((seat) => seat.meeting || seat === desks[0])) checkWalk(from, to);
});

test("Mola yerleri kendi odasındadır ve her masadan aynı kurallarla gidip dönülür", () => {
  assert.equal(new Set([...seats, ...spots].map((item) => item.id)).size, seats.length + spots.length);
  for (const spot of spots) {
    const { area } = rooms.find((room) => room.id === spot.room);
    assert.ok(spot.at[0] > area[0] && spot.at[0] < area[2] && spot.at[1] > area[1] && spot.at[1] < area[3], spot.id);
    if (spot.pair) assert.equal(spots.find((item) => item.id === spot.pair).pair, spot.id);
    for (const desk of desks.filter((seat) => !spot.staff || seat.room === spot.staff)) {
      checkWalk(desk, spot);
      checkWalk(spot, desk);
    }
    for (const seat of seats.filter((item) => item.meeting)) checkWalk(spot, seat);
  }
});

// Tekrarlanabilir rastgele sayı
const seeded = (seed) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648;
};

test("Molada aynı anda az kişi olur, sohbet iki kişiyle yapılır, dönen ajan hemen yeniden kalkmaz", () => {
  const people = desks.filter((seat) => seat.agent).map((seat) => ({ id: seat.agent, room: seat.room }));
  const seen = new Set();
  let [busy, ticks] = [0, 0];
  for (const seed of [3, 41, 977]) {
    const breaks = new Breaks(seeded(seed));
    const [since, home] = [new Map(), new Map()];
    for (let time = 0; time < 1_800; time += 0.5) {
      breaks.update(0.5, people, (id) => time - since.get(id) > 8);
      const away = people.filter((person) => breaks.spotOf(person.id));
      assert.ok(away.length <= 3);
      assert.equal(new Set(away.map((person) => breaks.spotOf(person.id).id)).size, away.length);
      for (const { id, room } of people) {
        const spot = breaks.spotOf(id);
        if (!spot) {
          if (since.delete(id)) home.set(id, time);
          continue;
        }
        seen.add(spot.kind);
        assert.ok(!spot.staff || spot.staff === room, `${id}: ${spot.id}`);
        if (since.has(id)) continue;
        since.set(id, time);
        if (home.has(id)) assert.ok(time - home.get(id) >= 79, id);
        if (spot.pair) assert.ok(away.some((other) => breaks.spotOf(other.id).id === spot.pair), id);
      }
      busy += away.length;
      ticks += 1;
    }
  }
  assert.deepEqual([...seen].sort(), ["kahve", "kanepe", "pano", "sohbet"]);
  // Ofis canlı görünür ama çoğunluk hep masasındadır.
  assert.ok(busy / ticks > 0.8 && busy / ticks < 3, (busy / ticks).toFixed(2));
});

test("İş gelen ajan molasını hemen bırakır, çalışan ve az kişilik ofiste kimse topluca kalkmaz", () => {
  const people = [{ id: "a", room: "yazilim" }, { id: "b", room: "yazilim" }, { id: "c", room: "tasarim" }];
  const breaks = new Breaks(seeded(7));
  const away = () => people.filter((person) => breaks.spotOf(person.id));
  for (let time = 0; time < 600; time += 0.5) {
    breaks.update(0.5, people, () => true);
    assert.ok(away().length <= 1);
    assert.ok(!away().some((person) => breaks.spotOf(person.id).pair));
  }
  for (let time = 0; time < 300 && away().length === 0; time += 0.5) breaks.update(0.5, people, () => false);
  const [person] = away();
  breaks.update(0.016, people.filter((item) => item !== person), () => false);
  assert.equal(breaks.spotOf(person.id), undefined);
  for (let time = 0; time < 300; time += 0.5) {
    breaks.update(0.5, [], () => true);
    assert.equal(away().length, 0);
  }
});

test("Karakterin yeri ve hareketi yalnızca görev durumundan çıkar", () => {
  const place = (status) => { const { room, clip } = aimOf(status); return [room, clip]; };
  assert.deepEqual(place("running"), [null, "calis"]);
  assert.deepEqual(place("reviewing"), ["kontrol", "incele"]);
  // Görüşme odası toplantı olmadıkça boş kalır.
  assert.deepEqual(place("waiting_user"), [null, "cagir"]);
  assert.deepEqual(place("waiting_connection"), [null, "cagir"]);
  for (const status of ["queued", "waiting", "waiting_quota", "interrupted", "blocked"]) assert.deepEqual(place(status), [null, "bekle"], status);
  for (const status of [undefined, "completed", "failed", "cancelled"]) assert.deepEqual(place(status), [null, "bosta"], status);
  assert.equal(lookOf("genel-mudur", () => true), "genel-mudur");
  assert.match(lookOf("sonradan-eklenen", () => false), /^yedek-[1-4]$/);
});

test("Etiketler üst üste binmez, dikkat isteyen ve seçili ajan her zaman okunur", () => {
  const tags = Array.from({ length: 20 }, (_, i) => ({ id: `a${i}`, x: 200 + (i % 5) * 60, y: 200 + Math.floor(i / 5) * 30, width: 110, rank: i === 7 ? 0 : i % 6 === 0 ? 1 : 4 }));
  const placed = arrange(tags);
  assert.equal(placed.size, 20);
  for (const tag of tags) if (tag.rank < 2) assert.equal(placed.get(tag.id).full, true, tag.id);
  const boxes = tags.filter((tag) => placed.get(tag.id).full).map((tag) => ({ ...tag, y: tag.y - placed.get(tag.id).lift }));
  assert.ok(boxes.length < 20 && pipSize < tagHeight);
  for (const a of boxes) for (const b of boxes) {
    if (a.id < b.id) assert.ok(Math.abs(a.x - b.x) >= 110 || Math.abs(a.y - b.y) >= tagHeight, `${a.id} ${b.id}`);
  }
});

test("Teslim özeti ajanın son sonucunu verir, içeriği ve eski kaydı vermez", async (context) => {
  const { call, workspace } = openServer(context);
  await workspace.start();
  const create = async (body) => (await call("POST", "/api/projects/genel/tasks", body)).json().id;
  const good = await create({ request: "Gizli konu", agentId: "is-analisti", scenario: "basarili" });
  const bad = await create({ request: "Gizli hata", agentId: "satis-uzmani", scenario: "hata" });
  await until(() => [good, bad].every((id) => ["completed", "failed"].includes(workspace.views.getTask("genel", id).status)), "görevlerin bitmesi");
  const response = await call("GET", "/api/deliveries");
  assert.equal(response.body.includes("Gizli"), false);
  const list = response.json();
  assert.deepEqual(new Map(list.map((item) => [item.agentId, [item.status, item.taskId]])),
    new Map([["is-analisti", ["completed", good]], ["satis-uzmani", ["failed", bad]]]));
  assert.ok(list.every((item) => Math.abs(Date.parse(item.finishedAt) - Date.now()) < 60_000));
  assert.deepEqual(workspace.views.listDeliveries(Date.now() + deliveryWindowMs + 60_000), []);
});

test("Sahne dosyaları aynı üretimden gelir ve boyut sınırının içindedir", () => {
  const { layout, screens } = readJson("ofis.json");
  assert.match(layout, /^[0-9a-f]{16}$/);
  for (const period of ["gunduz", "aksam"]) assert.equal(readJson(`izgara-${period}.json`).layout, layout, period);
  // Her masanın ekranı vardır, çalışan ajanın ekranı yanar.
  for (const seat of seats.filter((item) => !item.meeting)) assert.ok(screens.some((screen) => screen.seat === seat.id), seat.id);
  const total = ["ofis.bin", "ofis.json", "kisiler.glb", "isik-gunduz.webp", "isik-aksam.webp",
    "cevre.bin", "cevre-gunduz.webp", "cevre-aksam.webp"].reduce((sum, name) => sum + statSync(new URL(name, assets)).size, 0);
  assert.ok(total < 32e6, `${(total / 1e6).toFixed(1)} MB`);
});
