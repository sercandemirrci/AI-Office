import { join } from "node:path";
import { createChildEnv } from "./policy.ts";
import { killTree, runClient } from "./process.ts";

export type ProcessState = "gone" | "ours" | "other" | "unknown";

export interface Processes {
  inspect(pid: number, spawnedAt: number): Promise<ProcessState>;
  kill(pid: number): Promise<boolean>;
}

function exists(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

// Windows süreç kimliklerini yeniden kullanır. Başlangıç saati de eşleşmezse süreç AI Office'e ait sayılmaz.
export const systemProcesses: Processes = {
  async inspect(pid, spawnedAt) {
    if (!exists(pid)) return "gone";
    const env = createChildEnv(process.env);
    const powershell = join(env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const script = `([DateTimeOffset](Get-Process -Id ${Math.trunc(pid)} -ErrorAction Stop).StartTime).ToUnixTimeMilliseconds()`;
    const result = await runClient(powershell, ["-NoProfile", "-NonInteractive", "-Command", script], {
      cwd: env.TEMP ?? ".", env, timeoutMs: 20_000,
    });
    const started = Number(result.stdout.trim());
    if (result.status !== "completed" || !started) return exists(pid) ? "unknown" : "gone";
    return Math.abs(started - spawnedAt) <= 3_000 ? "ours" : "other";
  },
  kill: killTree,
};
