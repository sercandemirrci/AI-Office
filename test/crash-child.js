// Çökme testi için: ilk adımı bitirir, ikinci adımda gerçek bir alt süreç başlatır ve aniden kapanır.
// Windows, Node'un doğrudan alt süreçlerini ana süreçle birlikte kapatır. Hayatta kalan süreç için detached kullanılır.
import { spawn } from "node:child_process";
import { createOffice } from "../src/server/office/agents.ts";
import { openDatabase } from "../src/server/office/database.ts";
import { createEngine } from "../src/server/tasks/engine.ts";

const db = openDatabase(process.argv[2], "demo");
const ok = (data) => ({ status: "completed", data, detail: null, usage: null, durationMs: 0, retryable: false, closed: true });
const step = (id, bagimliliklar) => ({
  id, rol: "backend-developer", amac: id, kabul: "Hazır", zorluk: "kolay", oncelik: 2, bagimliliklar, sure_dk: 1,
  yetkiler: [], yazma_alani: ["src"], inceleme: false,
});
const adapter = {
  name: "demo",
  model: "sahte",
  async run(request) {
    if (request.output === "plan") return ok({ soru: null, adimlar: [step("ilk", []), step("ikinci", ["ilk"])] });
    if (!request.task.includes("Kabul edilmiş")) return ok({ ozet: "İlk çıktı" });
    const { pid } = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60_000)"], { detached: true, stdio: "ignore", windowsHide: true });
    request.onProcess(pid);
    process.stdout.write(`${pid}\n`, () => process.kill(process.pid, "SIGKILL"));
    await new Promise(() => {});
  },
};
const engine = createEngine({ db, office: createOffice(db), adapterFor: () => adapter });
await engine.start();
engine.createTask({ request: "İki adımlı iş" });
