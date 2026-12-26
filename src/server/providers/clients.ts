import { defaults, validSettings, type ModelSettings } from "./models.ts";
import { spawn } from "node:child_process";
import { access, readdir } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import type { Provider } from "./policy.ts";
import { runClient } from "./process.ts";

// Kurulum betiğinin, bilgisayarda istemci yoksa resmî paketleri koyduğu klasör.
export const clientsFolder = fileURLToPath(new URL("../../../.araclar/istemciler", import.meta.url));

// npm paketleri platforma özgü imzalı dosyayı kendi alt klasöründe taşır.
const sources = {
  claude: {
    folder: /^anthropic\.claude-code-(\d+(?:\.\d+)+)-win32-x64$/,
    file: ["resources", "native-binary", "claude.exe"],
    npm: [
      ["@anthropic-ai", "claude-code", "node_modules", "@anthropic-ai", "claude-code-win32-x64", "claude.exe"],
      ["@anthropic-ai", "claude-code", "bin", "claude.exe"],
    ],
    bundled: ["@anthropic-ai", "claude-code-win32-x64", "claude.exe"],
    program: "claude.exe",
    signer: "Anthropic, PBC",
  },
  codex: {
    folder: /^openai\.chatgpt-(\d+(?:\.\d+)+)-win32-x64$/,
    file: ["bin", "windows-x86_64", "codex.exe"],
    npm: [["@openai", "codex", "node_modules", "@openai", "codex-win32-x64", "vendor", "x86_64-pc-windows-msvc", "bin", "codex.exe"]],
    bundled: ["@openai", "codex-win32-x64", "vendor", "x86_64-pc-windows-msvc", "bin", "codex.exe"],
    program: "codex.exe",
    signer: "OpenAI OpCo, LLC",
  },
};

// Önce editör eklentilerine, sonra resmî kurulumun ve npm'in klasörlerine, PATH'e ve en son AI Office'in kendi klasörüne bakar.
// Bulunan dosya imzası doğrulanmadan çalıştırılmaz. Kurulu istemci yoksa null döner.
export async function findClient(provider: Provider, env: NodeJS.ProcessEnv, bundledRoot = clientsFolder): Promise<string | null> {
  const source = sources[provider];
  const home = env.USERPROFILE;
  const files: string[] = [];
  for (const editor of home ? [".vscode", ".vscode-insiders", ".cursor"] : []) {
    const root = join(home!, editor, "extensions");
    const newest = (await readdir(root).catch(() => []))
      .filter((name) => source.folder.test(name))
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
      .at(-1);
    if (newest) files.push(join(root, newest, ...source.file));
  }
  if (home) files.push(join(home, ".local", "bin", source.program));
  if (env.APPDATA) files.push(...source.npm.map((path) => join(env.APPDATA!, "npm", "node_modules", ...path)));
  files.push(...(env.PATH ?? env.Path ?? "").split(";").filter((folder) => isAbsolute(folder)).map((folder) => join(folder, source.program)));
  files.push(join(bundledRoot, "node_modules", ...source.bundled));
  for (const file of files) {
    if (await access(file).then(() => true, () => false)) return file;
  }
  return null;
}

export const hasOfficialSignature = (provider: Provider, file: string, env: NodeJS.ProcessEnv) => hasSignature(sources[provider].signer, file, env);

export async function hasSignature(signer: string, file: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  const powershell = join(env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const script =
    "$s = Get-AuthenticodeSignature -LiteralPath $env:AI_OFFICE_FILE; \"$($s.Status)|$($s.SignerCertificate.GetNameInfo('SimpleName', $false))\"";
  const result = await runClient(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], {
    cwd: env.TEMP ?? ".",
    env: { ...env, AI_OFFICE_FILE: file },
    timeoutMs: 20_000,
  });
  return result.status === "completed" && result.stdout.trim() === `Valid|${signer}`;
}

export async function readClaudeStatus(file: string, cwd: string, env: NodeJS.ProcessEnv): Promise<unknown> {
  const result = await runClient(file, ["auth", "status", "--json"], { cwd, env, timeoutMs: 20_000 });
  return JSON.parse(result.stdout);
}

// /usage ekranının verisini istemciye sorar. İleti gönderilmediği için model turu başlamaz.
// Yanıtın biçimi resmî SDK'da deneyseldir, bu yüzden okunamaması hata sayılmaz.
export async function readClaudeUsage(file: string, cwd: string, env: NodeJS.ProcessEnv): Promise<unknown> {
  const result = await runClient(file, [
    "-p", "--safe-mode", "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands",
    "--no-session-persistence", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
  ], {
    cwd, env, timeoutMs: 15_000,
    input: `${JSON.stringify({ type: "control_request", request_id: "kota", request: { subtype: "get_usage", skip_behaviors: true } })}\n`,
  });
  for (const line of result.stdout.split("\n")) {
    if (!line.trim()) continue;
    const event = JSON.parse(line) as { type?: string; response?: { subtype?: string; request_id?: string; response?: unknown } };
    if (event.type === "control_response" && event.response?.request_id === "kota" && event.response.subtype === "success") return event.response.response;
  }
  return null;
}

// App Server üzerinden yalnızca hesap ve kota okunur. Model turu başlatılmaz.
export function readCodexStatus(
  file: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
): Promise<{ account: unknown; limits: unknown }> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, ["app-server"], { cwd, env, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    let account: unknown;
    let limits: unknown;
    let limitsRefused = false;
    let failure: Error | undefined;
    const stop = (error?: Error) => {
      failure ??= error;
      child.kill();
    };
    const timer = setTimeout(() => stop(new Error("Codex hesap okuması zaman aşımına uğradı.")), 20_000);
    const send = (message: object) => child.stdin.write(`${JSON.stringify(message)}\n`);

    child.stdin.on("error", () => {});
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", () => {
      clearTimeout(timer);
      if (account !== undefined && limits !== undefined) resolve({ account, limits });
      else reject(failure ?? new Error("Codex hesap bilgisi alınamadı."));
    });
    createInterface({ input: child.stdout }).on("line", (line) => {
      let message: { id?: number; result?: { account?: unknown }; error?: unknown };
      try {
        message = JSON.parse(line);
      } catch {
        return stop(new Error("Codex yanıtı okunamadı."));
      }
      // Giriş yapılmamışsa istemci kota sorusunu reddeder. Hesap yanıtı boşsa bu bir hata değildir.
      if (message.error && message.id === 3) limitsRefused = true;
      else if (message.error) return stop(new Error("Codex hesap okuması reddedildi."));
      if (message.id === 1) {
        send({ method: "initialized", params: {} });
        send({ id: 2, method: "account/read", params: { refreshToken: false } });
        send({ id: 3, method: "account/rateLimits/read" });
      }
      if (message.id === 2) account = message.result?.account ?? null;
      if (message.id === 3 && !limitsRefused) limits = message.result ?? null;
      if (limitsRefused && account === null) limits = null;
      if (limitsRefused && account) return stop(new Error("Codex hesap okuması reddedildi."));
      if (account !== undefined && limits !== undefined) stop();
    });
    send({
      id: 1,
      method: "initialize",
      params: { clientInfo: { name: "ai_office", title: "AI Office", version: "0.1.0" } },
    });
  });
}

function selection(provider: Provider, settings: ModelSettings) {
  if (!validSettings(provider, settings)) throw new Error("Geçersiz model veya efor.");
  return [
    ...(settings.model === "auto" ? [] : ["--model", settings.model]),
    ...(settings.effort === "auto" ? [] : ["--effort", settings.effort]),
  ];
}

export const claudeArgs = (schema: object, settings = defaults("claude")) => [
  "-p", "--safe-mode", "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands",
  "--no-session-persistence", ...selection("claude", settings), "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--json-schema", JSON.stringify(schema),
];

const disabledCodexFeatures = [
  "shell_tool", "unified_exec", "apps", "plugins", "hooks", "multi_agent", "browser_use", "browser_use_external",
  "in_app_browser", "computer_use", "image_generation", "view_image", "tool_suggest", "sleep_tool",
];

export const codexArgs = (schemaFile: string, settings = defaults("codex")) => [
  "exec", "--ephemeral", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check", "--sandbox", "read-only",
  "--web-search", "disabled", "--no-subagents", "--no-read-memories", ...selection("codex", settings),
  ...disabledCodexFeatures.flatMap((name) => ["--disable", name]),
  "--color", "never", "--json", "--output-schema", schemaFile, "-",
];
