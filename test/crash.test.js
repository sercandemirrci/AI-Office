import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { openTempWorkspace, tempFolder, until } from "./helpers.js";

const rounds = Number(process.env.AI_OFFICE_CRASH_ROUNDS ?? 5);

// Uygulamayı başlatır, verilen sayıda işlem kesinleştikten kısa süre sonra aniden kapatır ve kesinleşen kayıtları döndürür.
function crash(root, round, afterLines, afterMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL("crash-app.js", import.meta.url)), root, String(round)], { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let errors = "";
    let killing = false;
    child.stderr.on("data", (chunk) => { errors += chunk; });
    child.stdout.on("data", (chunk) => {
      output += chunk;
      if (killing || output.split("\n").length <= afterLines) return;
      killing = true;
      setTimeout(() => child.kill("SIGKILL"), afterMs);
    });
    child.on("close", (code) => {
      if (code !== null && code !== 1) return reject(new Error(errors));
      if (!output) return reject(new Error(`Uygulama açılmadı: ${errors}`));
      // Kesilen son satır tamamlanmış sayılmaz.
      resolve(output.split("\n").slice(0, -1).map((line) => line.split(" ")));
    });
  });
}

function assertConsistent({ db, files, directory, backups }, root, label) {
  const rows = (sql) => db.prepare(sql).all().map((row) => ({ ...row }));
  const none = (sql, text) => assert.deepEqual(rows(sql), [], `${label}: ${text}`);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok", label);
  none("PRAGMA foreign_key_check", "kopuk ilişki");
  db.exec("INSERT INTO search_index (search_index) VALUES ('integrity-check')");
  none("SELECT id FROM tasks WHERE (finished_at IS NOT NULL) <> (status IN ('completed', 'failed', 'cancelled'))", "bitiş zamanı durumla uyuşmuyor");
  none(`SELECT t.id FROM tasks t JOIN steps s ON s.task_id = t.id WHERE t.status = 'completed'
    AND (s.status <> 'completed' OR s.output IS NULL OR s.output_version < 1)`, "biten görevde eksik adım");
  none("SELECT id FROM tasks WHERE id NOT IN (SELECT task_id FROM steps)", "adımsız görev");
  none(`SELECT s.id FROM steps s WHERE s.status = 'completed' AND NOT EXISTS (SELECT 1 FROM runs r WHERE r.step_id = s.id AND r.status = 'completed')`, "çalışması olmayan tamamlanmış adım");
  none("SELECT request_key FROM tasks WHERE request_key IS NOT NULL GROUP BY request_key HAVING COUNT(*) > 1", "yinelenen görev");
  none("SELECT id FROM runs WHERE status = 'running' AND id NOT IN (SELECT run_id FROM provider_slots)", "sahipsiz çalışma");
  none("SELECT planned_at FROM schedule_runs WHERE status IN ('started', 'caught_up') AND task_id IS NULL", "görevsiz zamanlanmış çalışma");
  none("SELECT id FROM tasks WHERE id NOT IN (SELECT ref_id FROM search_documents WHERE kind = 'task')", "aranamayan görev");
  none("SELECT id FROM memory_entries WHERE NOT EXISTS (SELECT 1 FROM memory_versions v WHERE v.entry_id = id AND v.version = memory_entries.version)", "sürümü olmayan hafıza kaydı");
  // Biten her görevin tek raporu ve tek teslim bildirimi vardır.
  none(`SELECT t.id FROM tasks t WHERE t.kind = 'task' AND t.finished_at IS NOT NULL
    AND (SELECT COUNT(*) FROM artifacts a WHERE a.source_key = 'rapor:' || t.id || ':' || t.finished_at) <> 1`, "raporsuz görev");
  none(`SELECT t.id FROM tasks t WHERE t.status = 'completed' AND (SELECT COUNT(*) FROM notifications n WHERE n.task_id = t.id AND n.kind = 'teslim') <> 1`, "teslim bildirimi tek değil");
  const known = rows("SELECT id FROM artifacts").map(({ id }) => id);
  known.forEach((id) => files.read("genel", id));
  assert.deepEqual(readdirSync(join(directory, "dosyalar", "genel")).sort(), known.sort(), `${label}: kayıtsız veya eksik dosya`);
  assert.deepEqual(existsSync(join(directory, "gecici")) ? readdirSync(join(directory, "gecici")) : [], [], `${label}: yarım dosya`);
  assert.deepEqual(readdirSync(join(root, "yedekler")).filter((name) => name.startsWith("eksik-")), [], `${label}: yarım yedek`);
  assert.ok(backups.list().every((item) => item.damaged.length === 0), label);
}

function assertKept({ db, backups }, facts, label) {
  const has = (sql, id) => db.prepare(sql).get(id) !== undefined;
  for (const [kind, id] of facts) {
    const kept = {
      hazir: () => true,
      gorev: () => has("SELECT 1 FROM tasks WHERE id = ?", id),
      bitti: () => has("SELECT 1 FROM tasks WHERE id = ? AND status = 'completed'", id),
      dosya: () => has("SELECT 1 FROM artifacts WHERE id = ?", id),
      hafiza: () => has("SELECT 1 FROM memory_entries WHERE id = ? AND version = 2 AND content = 'Işık kapansın'", id),
      silindi: () => !has("SELECT 1 FROM artifacts WHERE id = ?", id),
      yedek: () => backups.list().some((item) => item.id === id),
    }[kind];
    assert.ok(kept(), `${label}: kesinleşen kayıt kayboldu, ${kind} ${id}`);
  }
}

test("Rastgele anlarda çöken uygulama her açılışta tutarlıdır, kesinleşen kayıt kaybolmaz, yarım iş kendiliğinden yinelenmez", { timeout: 600_000 }, async (context) => {
  const root = tempFolder(context);
  const facts = [];
  let interrupted = 0;
  let stoppedRounds = 0;
  const open = async () => {
    const workspace = openTempWorkspace(context, { root, limits: { retryDelayMs: 20 } });
    await workspace.start();
    return workspace;
  };
  for (let round = 0; round < rounds; round += 1) {
    const afterLines = 6 + Math.floor(Math.random() * 60);
    const afterMs = Math.floor(Math.random() * 40);
    const label = `${round + 1}. çökme, ${afterLines} işlem ve ${afterMs} ms sonra`;
    facts.push(...await crash(root, round, afterLines, afterMs));

    // Kesilen adımlar açılışta görülür ve kullanıcı istemeden yeniden çalışmaz.
    const workspace = await open();
    const { db, engine, views } = workspace;
    const stuck = db.prepare("SELECT id, task_id AS taskId, (SELECT COUNT(*) FROM runs r WHERE r.step_id = steps.id) AS runs FROM steps WHERE status = 'interrupted'").all();
    interrupted += stuck.length;
    assertKept(workspace, facts, label);
    // Çökme durdurma emrinden hemen sonra geldiyse emir korunur, kullanıcı kuyruğu açana kadar hiçbir iş başlamaz.
    if (engine.queueState().stopped) {
      stoppedRounds += 1;
      const runCount = () => db.prepare("SELECT COUNT(*) AS n FROM runs").get().n;
      const before = runCount();
      await new Promise((resolve) => setTimeout(resolve, 200));
      assert.deepEqual([runCount(), engine.queueState().slots.length], [before, 0], `${label}: durdurulmuş kuyruk iş başlattı`);
      engine.clearStop();
    }
    // Sırada bekleyen işler sürer, bitince denetim yapılır.
    await until(() => db.prepare("SELECT 1 FROM steps WHERE status IN ('queued', 'running', 'reviewing')").get() === undefined, `${label}: kuyruk boşalmadı`);
    for (const { id, runs } of stuck) {
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM runs WHERE step_id = ?").get(id).n, runs, `${label}: yarım iş kendiliğinden yinelendi`);
    }
    assertConsistent(workspace, root, label);
    assert.deepEqual([engine.queueState().slots.length, db.prepare("SELECT COUNT(*) AS n FROM file_locks").get().n], [0, 0], label);

    // Kullanıcı devam ettirince bütün işler teslim edilir.
    const tasks = [...new Set(db.prepare("SELECT id FROM tasks WHERE status = 'interrupted'").all().map(({ id }) => id))];
    tasks.forEach((id) => engine.resumeTask(id));
    await until(() => tasks.every((id) => views.getTask("genel", id).status === "completed"), `${label}: devam eden işler bitmedi`);
    assertConsistent(workspace, root, `${label}, devamdan sonra`);
    await workspace.close();
  }
  assert.ok(facts.length > rounds * 5, "Çökmeden önce yeterince iş yapılmadı");
  context.diagnostic(`${rounds} çökme, ${facts.length} kesinleşmiş kayıt, ${interrupted} yarım adım, ${stoppedRounds} durdurulmuş açılış`);

  // Son yedek de aynı denetimlerden geçer ve kullanıcı kuyruğu açana kadar hiçbir iş başlatmaz.
  let workspace = await open();
  const backup = workspace.backups.create();
  const restore = workspace.backups.prepareRestore(backup.id);
  const count = (space) => ["tasks", "steps", "runs", "artifacts", "memory_entries", "notifications", "schedule_runs"].map((table) => space.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n);
  const expected = count(workspace);
  workspace.backups.activate(restore.id);
  await workspace.close();
  workspace = await open();
  assert.equal(workspace.directory, join(root, "geri-yukleme", restore.id));
  assert.equal(workspace.engine.queueState().stopped, true);
  assert.deepEqual(count(workspace), expected);
  assertKept(workspace, facts, "geri yükleme");
  assertConsistent(workspace, root, "geri yükleme");
  await workspace.close();
});
