// Resmî Claude Code ve Codex istemcilerini bulur, eksikse kurar ve kendi giriş ekranlarını açar.
// Girişi resmî istemci yapar. Bu betik parola veya anahtar okumaz, model isteği göndermez.
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { createCliAdapter } from "../../src/server/providers/cli.ts";
import { clientsFolder, findClient, hasOfficialSignature } from "../../src/server/providers/clients.ts";
import { createChildEnv } from "../../src/server/providers/policy.ts";

const services = [
  { provider: "claude", name: "Claude Code", account: "Claude", login: ["auth", "login", "--claudeai"], pack: "@anthropic-ai/claude-code" },
  { provider: "codex", name: "Codex", account: "ChatGPT", login: ["login"], pack: "@openai/codex" },
];

async function ask(question) {
  if (!process.stdin.isTTY) return false;
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await lines.question(`${question} (E/H) `).catch(() => "h");
  lines.close();
  return !/^\s*h/i.test(answer);
}

const start = (file, args, options = {}) => new Promise((resolve) => {
  const child = spawn(file, args, { stdio: "inherit", ...options });
  child.once("error", () => resolve(false));
  child.once("close", (code) => resolve(code === 0));
});

// npm, çalışan Node'un yanındaki resmî kopyadır. Paketlerin kurulum betikleri çalıştırılmaz.
export async function install(pack) {
  await mkdir(clientsFolder, { recursive: true });
  await writeFile(join(clientsFolder, "package.json"), '{ "private": true }\n', { flag: "wx" }).catch(() => {});
  const npm = join(process.execPath, "..", "node_modules", "npm", "bin", "npm-cli.js");
  return start(process.execPath, [npm, "install", `${pack}@latest`, "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: clientsFolder });
}

async function main() {
  let ready = 0;
  for (const { provider, name, account, login, pack } of services) {
    const read = () => createCliAdapter(provider).connect(provider);
    console.log(`\n${name} denetleniyor...`);
    let state = await read();
    if (state.setup === "missing") {
      if (!await ask(`${name} bu bilgisayarda yok. Resmî sürüm bu klasöre kurulsun mu? Yaklaşık 170 MB iner.`)) { console.log(`${name} atlandı.`); continue; }
      if (!await install(pack)) { console.log(`${name} kurulamadı. İnternet bağlantısını denetleyip hesap-bagla.cmd dosyasını yeniden çalıştırın.`); continue; }
      state = await read();
    }
    if (state.setup === "signed_out") {
      if (!await ask(`${account} hesabına giriş yapılmamış. Tarayıcıda giriş sayfası açılsın mı?`)) { console.log(`${name} atlandı.`); continue; }
      const env = createChildEnv(process.env);
      const file = await findClient(provider, process.env);
      if (file && await hasOfficialSignature(provider, file, env)) await start(file, login, { env });
      state = await read();
    }
    // Plan okunduysa hesap bağlıdır. Ücret teyidi panelde verilir.
    if (!state.setup && state.plan) { ready += 1; console.log(`${name} hazır.`); }
    else console.log(`${name} henüz hazır değil. Panelde Kullanım ve hesap ekranı nedenini gösterir.`);
  }
  console.log(ready === 0
    ? "\nBağlı hesap yok. Sonra hesap-bagla.cmd ile bağlayabilir, o zamana kadar demo.cmd ile deneyebilirsin."
    : "\nSon adım: panelde Kullanım ve hesap ekranında hesabı teyit et.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
