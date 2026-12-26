import { existsSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "../../src/server/app.ts";
import { createSessions } from "../../src/server/session.ts";
import { openTempWorkspace } from "../helpers.js";

const webRoot = fileURLToPath(new URL("../../dist/web/", import.meta.url));
// Kurulu Chromium tabanlı tarayıcı boş bir profille açılır. Test için tarayıcı indirilmez.
const candidates = [
  process.env.AI_OFFICE_BROWSER,
  `${process.env["ProgramFiles(x86)"]}\\Microsoft\\Edge\\Application\\msedge.exe`,
  `${process.env.ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe`,
  `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`,
  `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
  `${process.env.ProgramFiles}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`,
];

export async function launch(args = []) {
  if (!existsSync(webRoot)) throw new Error("Önce npm run build çalıştırın.");
  const executablePath = candidates.find((path) => path && existsSync(path));
  if (!executablePath) throw new Error("Edge, Chrome veya Brave bulunamadı. AI_OFFICE_BROWSER ile tarayıcı yolunu verin.");
  return chromium.launch({ executablePath, args });
}

const freePort = () => new Promise((resolve, reject) => {
  const probe = createNetServer().once("error", reject).listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

// Panel, sunucu ve oturumla birlikte açılır. stop ve listen, bağlantı kesintisini canlandırır.
export async function openPanel(context, browser, options = {}) {
  const { mode = "demo", sessions = createSessions(mode), ...rest } = options;
  // Tarayıcının son bildirim istekleri bitmeden geçici veritabanı kapanmasın.
  let browserContext, app;
  context.after(async () => {
    await browserContext?.close();
    await app?.close();
  });
  const workspace = openTempWorkspace(context, { mode, ...rest });
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const listen = async (with_ = sessions) => {
    app = createServer({ workspace, sessions: with_, port, webRoot });
    await app.listen({ host: "127.0.0.1", port });
  };
  const stop = () => app.close();
  await listen();
  await workspace.start();
  browserContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "tr-TR" });
  const page = await browserContext.newPage();
  page.setDefaultTimeout(8_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const go = (screen, project = "genel") => page.goto(`${url}/#/${project}/${screen}`);
  await page.goto(`${url}/giris?anahtar=${sessions.issueTicket()}`);
  await page.getByRole("heading", { level: 1, name: "Genel bakış" }).waitFor();
  return { page, browserContext, workspace, url, go, listen, stop, errors };
}
