import { spawn } from "node:child_process";

export interface RunOptions {
  cwd: string;
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
  input?: string;
  signal?: AbortSignal;
  onOutput?: (chunk: string) => void;
  onSpawn?: (pid: number) => void;
}

export interface RunResult {
  status: "completed" | "failed" | "cancelled" | "timed_out";
  code: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  // false ise süreç ağacının kapandığı doğrulanamadı, yeni görev başlatılmamalı.
  closed: boolean;
}

const maxOutput = 2_000_000;
const closeWaitMs = 5_000;

export function killTree(pid: number): Promise<boolean> {
  return new Promise((resolve) => {
    const taskkill = `${process.env.SystemRoot ?? "C:\\Windows"}\\System32\\taskkill.exe`;
    const killer = spawn(taskkill, ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    killer.on("error", () => resolve(false));
    killer.on("close", (code) => resolve(code === 0));
  });
}

export function runClient(file: string, args: string[], options: RunOptions): Promise<RunResult> {
  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = "";
    let stderr = "";
    let stop: "cancelled" | "timed_out" | undefined;
    let killed: Promise<boolean> | undefined;
    let closeTimer: NodeJS.Timeout | undefined;
    let settled = false;

    const finish = (status: RunResult["status"], code: number | null, closed: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(closeTimer);
      options.signal?.removeEventListener("abort", abort);
      resolve({ status, code, stdout, stderr, durationMs: Date.now() - started, closed });
    };
    const halt = (reason: "cancelled" | "timed_out") => {
      if (stop || settled) return;
      stop = reason;
      killed = child.pid ? killTree(child.pid) : Promise.resolve(true);
      closeTimer = setTimeout(() => finish(reason, null, false), closeWaitMs);
    };
    const abort = () => halt("cancelled");

    if (options.signal?.aborted) {
      resolve({ status: "cancelled", code: null, stdout, stderr, durationMs: 0, closed: true });
      return;
    }

    const child = spawn(file, args, { cwd: options.cwd, env: options.env, shell: false, windowsHide: true });
    const timer = setTimeout(() => halt("timed_out"), options.timeoutMs);
    if (child.pid) options.onSpawn?.(child.pid);
    options.signal?.addEventListener("abort", abort, { once: true });

    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      if (stop) return;
      stdout = (stdout + chunk).slice(0, maxOutput);
      options.onOutput?.(chunk);
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(0, maxOutput);
    });
    child.stdin.on("error", () => {});
    child.stdin.end(options.input ?? "");
    child.on("error", (error) => {
      stderr += error.message;
      finish("failed", null, true);
    });
    child.on("close", async (code) => {
      const treeClosed = killed ? await killed : true;
      finish(stop ?? (code === 0 ? "completed" : "failed"), code, treeClosed);
    });
  });
}
