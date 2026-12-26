// Çökme testi için: uygulamanın bütün yazma yollarını art arda çalıştırır. Ana süreç bunu rastgele bir anda zorla kapatır.
// Kesinleşen her işlem, sonucu döndükten sonra çıktıya yazılır. Yazılan hiçbir kayıt çökmeden sonra kaybolmamalıdır.
import { writeSync } from "node:fs";
import { openWorkspace } from "../src/server/workspace.ts";

const [root, round] = process.argv.slice(2);
const workspace = openWorkspace({ root, mode: "demo", demoDelayMs: 2, limits: { retryDelayMs: 20 } });
const { engine, files, memory, approvals, backups, scheduler, db } = workspace;
const say = (kind, id) => writeSync(1, `${kind} ${id}\n`);
await workspace.start();
engine.clearStop();
const work = { agentId: "is-analisti", priority: 2, review: false, scenario: "basarili", zone: "Europe/Istanbul", catchUp: true };
const schedule = scheduler.create("genel", { ...work, request: "Her gün", rule: { type: "weekly", days: [1, 2, 3, 4, 5, 6, 7], time: "09:00" } });
let nextAt = schedule.nextAt;
const said = new Set();
say("hazir", round);

for (let index = 0; ; index += 1) {
  const key = `${round}-${index}`;
  say("gorev", engine.createTask({ request: `Görev ${key}`, scenario: ["coklu", "ret", "gecici", "basarili"][index % 4], requestKey: key }));
  say("dosya", files.add({ projectId: "genel", name: `belge-${index % 5}.txt`, content: `İçerik ${key}`.repeat(200), kind: "belge" }).id);
  const note = memory.create("genel", { kind: "karar", title: `Karar ${key}`, content: "Işık açık kalsın" });
  memory.update("genel", note.id, 1, { content: "Işık kapansın" });
  say("hafiza", note.id);
  if (index % 3 === 0) {
    const old = files.add({ projectId: "genel", name: "silinecek.txt", content: key, kind: "belge" });
    files.setStatus("genel", old.id, "archived");
    const request = approvals.request("dosya_sil", { projectId: "genel", fileId: old.id });
    await approvals.approve(request.id, request.digest);
    say("silindi", old.id);
  }
  if (index % 4 === 1) {
    scheduler.tick(nextAt);
    nextAt = scheduler.get("genel", schedule.id).nextAt;
  }
  if (index % 5 === 2) say("yedek", backups.create().id);
  if (index % 6 === 5) {
    workspace.stopAll();
    engine.clearStop();
  }
  await new Promise((resolve) => setTimeout(resolve, 5));
  for (const { id } of db.prepare("SELECT id FROM tasks WHERE status = 'completed'").all()) {
    if (!said.has(id)) say("bitti", id);
    said.add(id);
  }
}
