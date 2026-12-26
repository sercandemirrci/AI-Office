import { spawn } from "node:child_process";
import { join } from "node:path";

// Adresi Windows'un varsayılan tarayıcısında açar. Kabuk kullanılmaz. Açılamazsa bağlantı pencerede zaten yazılıdır.
export function openInBrowser(url: string) {
  const child = spawn(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "rundll32.exe"), ["url.dll,FileProtocolHandler", url], {
    detached: true,
    stdio: "ignore",
  });
  child.on("error", () => {});
  child.unref();
}
