import { access, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { devPort, host, loginPath, portFor } from "./address.ts";
import { createServer } from "./app.ts";
import { openInBrowser } from "./browser.ts";
import type { Mode } from "./office/database.ts";
import { restrictToOwner } from "./projects/paths.ts";
import { createCliAdapter } from "./providers/cli.ts";
import { createSessions } from "./session.ts";
import { openWorkspace, type Workspace } from "./workspace.ts";

const webDirectory = new URL("../../dist/web/", import.meta.url);
const dataDirectory = fileURLToPath(new URL("../../.ai-office", import.meta.url));
const apiOnly = process.argv.includes("--api-only");
// Masaüstü kısayolu bu seçenekle başlatır, panel kendiliğinden açılır.
const autoOpen = process.argv.includes("--open");
const mode: Mode = process.argv.includes("--demo") ? "demo" : "gercek";
const port = portFor(mode);
let workspace: Workspace | undefined;

try {
  if (!apiOnly) await access(new URL("index.html", webDirectory));

  await mkdir(dataDirectory, { recursive: true });
  if (!(await restrictToOwner(dataDirectory))) {
    console.error("Uyarı: .ai-office klasörünün izinleri daraltılamadı. Bu bilgisayardaki başka hesaplar verileri okuyabilir.");
  }
  workspace = openWorkspace({
    root: join(dataDirectory, mode),
    mode,
    demoDelayMs: 1_500,
    adapters: mode === "demo" ? undefined : { claude: createCliAdapter("claude"), codex: createCliAdapter("codex") },
  });
  const sessions = createSessions(mode);
  const app = createServer({
    workspace,
    sessions,
    webRoot: apiOnly ? undefined : fileURLToPath(webDirectory),
    extraOrigins: apiOnly ? [`http://${host}:${devPort}`] : [],
  });
  await app.listen({ host, port });
  await workspace.start();
  console.log(`AI Office ${mode === "demo" ? "demo modunda " : ""}çalışıyor.`);
  // Panel yalnızca bu tek kullanımlık bağlantıyla açılır.
  const showLink = () => {
    const link = `http://${host}:${apiOnly ? devPort : port}${loginPath}?anahtar=${sessions.issueTicket()}`;
    console.log(`Tek kullanımlık giriş bağlantısı: ${link}`);
    if (autoOpen) openInBrowser(link);
  };
  showLink();
  console.log(autoOpen
    ? "Panel tarayıcıda açılıyor. Paneli yeniden açmak için Enter tuşuna basın. Bu pencereyi kapatınca AI Office durur."
    : "Yeni bağlantı için Enter tuşuna basın. Durdurmak için Ctrl+C kullanın.");
  process.stdin.on("data", showLink);
  process.stdin.on("error", () => {});
  process.stdin.unref?.();

  const stop = () => void app.close().then(() => workspace?.close());
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  // Windows'ta pencere kapatılınca gelir. Çalışan işler düzgün kapanır.
  process.once("SIGHUP", stop);
} catch (error) {
  await workspace?.close();
  const locked = error instanceof Error && /database is locked/i.test(error.message);
  if (locked && autoOpen) {
    // Kısayola ikinci kez tıklandı. Tarayıcının açık oturumu varsa panel doğrudan gelir.
    openInBrowser(`http://${host}:${port}/`);
  } else {
    console.error(
      locked
        ? "AI Office bu profilde zaten çalışıyor. Önce açık olan pencereyi durdurun."
        : `AI Office başlatılamadı. Derleme çıktısını ve ${port} numaralı portu kontrol edin.`,
    );
    if (!locked) console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
