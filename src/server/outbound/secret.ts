import { join } from "node:path";
import { OfficeError } from "../office/agents.ts";
import { createChildEnv } from "../providers/policy.ts";
import { runClient } from "../providers/process.ts";

export interface Secrets {
  protect(text: string): Promise<string>;
  reveal(value: string): Promise<string>;
}

// Değer komut satırında değil, giriş akışında taşınır.
async function convert(method: "Protect" | "Unprotect", value: string): Promise<string | null> {
  const env = createChildEnv(process.env);
  const powershell = join(env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const script = [
    "$ErrorActionPreference = 'Stop'", "Add-Type -AssemblyName System.Security",
    "$value = [Convert]::FromBase64String([Console]::In.ReadToEnd())",
    "$purpose = [Text.Encoding]::UTF8.GetBytes('ai-office-dis-baglanti')",
    `[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${method}($value, $purpose, 'CurrentUser'))`,
  ].join("; ");
  const result = await runClient(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], { cwd: env.TEMP ?? ".", env, timeoutMs: 20_000, input: value });
  return result.status === "completed" && result.stdout.trim() ? result.stdout.trim() : null;
}

// Windows'un hesaba bağlı şifrelemesi (DPAPI). Veritabanı ve yedekler yalnızca şifreli değeri taşır.
export const windowsSecrets: Secrets = {
  async protect(text) {
    return await convert("Protect", Buffer.from(text, "utf8").toString("base64")) ?? fail("Adres güvenli biçimde saklanamadı.");
  },
  async reveal(value) {
    const plain = await convert("Unprotect", value) ?? fail("Adres bu Windows hesabında açılamadı. Bağlantıyı kaldırıp yeniden ekleyin.");
    return Buffer.from(plain, "base64").toString("utf8");
  },
};

function fail(message: string): never {
  throw new OfficeError(409, message);
}
