import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createCliAdapter } from "../src/server/providers/cli.ts";
import { findClient } from "../src/server/providers/clients.ts";
import { scan } from "../tools/share/check.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const inGit = (() => { try { execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, stdio: "ignore" }); return true; } catch { return false; } })();

test("Depoda kişisel klasör yolu, e-posta veya erişim anahtarı yoktur", { skip: !inGit && "Git deposu değil" }, () => {
  assert.deepEqual(scan(), []);
  // Denetimin boşa geçmediği, depoda kesin bulunan bir sözcükle görülür.
  assert.ok(scan({ identity: ["Genel Müdür"] }).some((item) => item.endsWith("README.md")));
});

async function computer(context) {
  const home = await mkdtemp(join(tmpdir(), "ai-office-istemci-"));
  context.after(() => rm(home, { recursive: true, force: true }));
  const put = (...path) => {
    const file = join(home, ...path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, "sahte");
    return file;
  };
  return { home, put, env: { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, USERPROFILE: home, APPDATA: join(home, "AppData", "Roaming"), PATH: `${join(home, "yol")};goreli` } };
}

test("Resmî istemci editör eklentisinde, resmî kurulumda, npm klasöründe ve PATH'te bulunur", async (context) => {
  const { home, put, env } = await computer(context);
  const empty = join(home, "yok");
  for (const provider of ["claude", "codex"]) assert.equal(await findClient(provider, env, empty), null);
  const bundled = put("istemciler", "node_modules", "@openai", "codex-win32-x64", "vendor", "x86_64-pc-windows-msvc", "bin", "codex.exe");
  assert.equal(await findClient("codex", env, join(home, "istemciler")), bundled);
  const inPath = put("yol", "codex.exe");
  assert.equal(await findClient("codex", env), inPath);
  const npm = put("AppData", "Roaming", "npm", "node_modules", "@openai", "codex", "node_modules", "@openai", "codex-win32-x64", "vendor", "x86_64-pc-windows-msvc", "bin", "codex.exe");
  assert.equal(await findClient("codex", env), npm);
  const native = put(".local", "bin", "claude.exe");
  assert.equal(await findClient("claude", env), native);
  put(".vscode", "extensions", "anthropic.claude-code-2.9.0-win32-x64", "resources", "native-binary", "claude.exe");
  const newest = put(".vscode", "extensions", "anthropic.claude-code-2.10.0-win32-x64", "resources", "native-binary", "claude.exe");
  assert.equal(await findClient("claude", env), newest);
});

test("Eksik kurulum, imzasız dosya ve yapılmamış giriş ayrı bildirilir, imzasız dosya çalıştırılmaz", async (context) => {
  const { put, env } = await computer(context);
  assert.equal((await createCliAdapter("claude", env, { findClient: async () => null }).connect("claude")).setup, "missing");
  put("yol", "claude.exe");
  const calls = [];
  const unsigned = await createCliAdapter("claude", env, { runClient: async () => { calls.push(1); } }).connect("claude");
  assert.deepEqual([unsigned.setup, unsigned.state, calls.length], [undefined, "blocked", 0]);
  assert.match(unsigned.reasons.join(" "), /resmî imzası doğrulanamadı/);
  const signedOut = {
    findClient: async () => "C:\\sahte\\istemci.exe", hasOfficialSignature: async () => true,
    runClient: async () => ({ status: "completed", code: 0, stdout: "1.0", stderr: "", durationMs: 1, closed: true }),
    readClaudeStatus: async () => ({ loggedIn: false, authMethod: "none" }), readClaudeUsage: async () => null,
    readCodexStatus: async () => ({ account: null, limits: null }),
  };
  for (const provider of ["claude", "codex"]) {
    const connection = await createCliAdapter(provider, env, signedOut).connect(provider);
    assert.deepEqual([connection.setup, connection.state, connection.quota], ["signed_out", "blocked", null]);
  }
});
