import assert from "node:assert/strict";
import test from "node:test";
import { createChildEnv, evaluateClaude, evaluateCodex } from "../src/server/providers/policy.ts";
import { runClient } from "../src/server/providers/process.ts";
import { parseClaudeResult, parseCodexEvents } from "../src/server/providers/results.ts";

const now = 1_800_000_000_000;
const env = { SystemRoot: "C:\\Windows" };
const claude = { loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", subscriptionType: "pro" };
const claudeOk = { provider: "claude", plan: "pro", paidUsageOff: true, confirmedAt: now };
const account = { type: "chatgpt", planType: "plus" };
const codexOk = { provider: "codex", plan: "plus", paidUsageOff: true, confirmedAt: now };
const limits = (rate = {}, extra = {}) => ({
  ordinaryUsageAllowed: true,
  rateLimits: { credits: { hasCredits: false, unlimited: false }, rateLimitReachedType: null, ...rate },
  ...extra,
});

test("Doğrulanmış abonelik ve güncel teyit başlatmaya izin verir", () => {
  assert.deepEqual(evaluateClaude(claude, env, claudeOk, now), { allowed: true, reasons: [], quotaOnly: false });
  assert.deepEqual(evaluateCodex(account, limits(), env, codexOk, now), { allowed: true, reasons: [], quotaOnly: false });
});

test("Claude eksik giriş, API anahtarı ve teyitsiz hesapta engellenir", () => {
  const blocked = (status, confirmation = claudeOk, childEnv = env) =>
    assert.equal(evaluateClaude(status, childEnv, confirmation, now).allowed, false);
  blocked({ loggedIn: false, authMethod: "none", apiProvider: "firstParty" });
  blocked({ ...claude, apiKeySource: "ANTHROPIC_API_KEY" });
  blocked({ ...claude, apiProvider: "bedrock" });
  blocked(null);
  blocked(claude, { ...claudeOk, paidUsageOff: false });
  blocked(claude, { ...claudeOk, confirmedAt: now - 61 * 60 * 1000 });
  blocked(claude, { ...claudeOk, provider: "codex" });
  blocked({ ...claude, subscriptionType: "max" });
  assert.equal(evaluateClaude(claude, env, undefined, now).allowed, false);
  for (const name of ["ANTHROPIC_API_KEY", "anthropic_auth_token", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "ANTHROPIC_BASE_URL"]) {
    blocked(claude, claudeOk, { ...env, [name]: "sahte" });
  }
});

test("Codex API girişi, kredi, dolu kota ve beklenmeyen planda engellenir", () => {
  const blocked = (acc, lim, childEnv = env) =>
    assert.equal(evaluateCodex(acc, lim, childEnv, codexOk, now).allowed, false);
  blocked({ type: "apiKey" }, limits());
  blocked({ ...account, planType: "baska_plan" }, limits());
  blocked(account, limits({ credits: { hasCredits: true, unlimited: false } }));
  blocked(account, limits({ credits: undefined }));
  blocked(account, limits({ rateLimitReachedType: "primary" }));
  blocked(account, limits({}, { ordinaryUsageAllowed: false }));
  blocked(null, null);
  blocked(account, limits(), { ...env, OPENAI_API_KEY: "sahte" });
  blocked(account, limits(), { ...env, CODEX_API_KEY: "sahte" });
});

test("Alt süreç ortamına yalnızca izinli değişkenler geçer", () => {
  const child = createChildEnv({ ...env, OPENAI_API_KEY: "sahte", CLAUDECODE: "1", PATH: "C:\\baska", TEMP: "C:\\t" });
  assert.deepEqual(child, { SystemRoot: "C:\\Windows", TEMP: "C:\\t", PATH: "C:\\Windows\\System32;C:\\Windows" });
});

test("Claude sonucu şema, limit ve hata durumlarına ayrılır", () => {
  const result = (extra) => parseClaudeResult(JSON.stringify({ type: "result", is_error: false, ...extra }));
  assert.equal(result({ structured_output: { ozet: "Toplantı ertelendi" }, usage: { input_tokens: 1, output_tokens: 2 } }).outcome, "ok");
  assert.equal(result({ structured_output: { ozet: "x", fazla: 1 } }).outcome, "error");
  assert.equal(result({ is_error: true, result: "You've hit your usage limit" }).outcome, "limit");
  assert.equal(result({ is_error: true, result: "Not logged in" }).outcome, "error");
  assert.equal(parseClaudeResult("bozuk").outcome, "error");
});

test("Codex olayları şema, limit, yarım tur ve araç kullanımına ayrılır", () => {
  const lines = (...events) => parseCodexEvents(events.map((event) => JSON.stringify(event)).join("\n"));
  const message = { type: "item.completed", item: { type: "agent_message", text: '{"ozet":"Toplantı ertelendi"}' } };
  const done = { type: "turn.completed", usage: { input_tokens: 1, output_tokens: 2 } };
  assert.equal(lines(message, done).outcome, "ok");
  assert.equal(lines(message).outcome, "error");
  assert.equal(lines({ type: "item.started", item: { type: "command_execution" } }, message, done).outcome, "unsafe");
  assert.equal(lines({ type: "turn.failed", error: { message: "You've hit your usage limit." } }).outcome, "limit");
});

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const treeScript = `
  const child = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  console.log(process.pid + "," + child.pid);
  setInterval(() => {}, 1000);`;

async function stopTree(options) {
  const controller = new AbortController();
  let pids = [];
  const result = await runClient(process.execPath, ["-e", treeScript], {
    cwd: process.cwd(),
    env: createChildEnv(process.env),
    signal: controller.signal,
    onOutput: (chunk) => {
      pids = chunk.trim().split(",").map(Number);
      if (options.cancel) controller.abort();
    },
    timeoutMs: options.timeoutMs,
  });
  assert.equal(pids.length, 2);
  assert.equal(result.closed, true);
  assert.deepEqual(pids.map(alive), [false, false]);
  return result.status;
}

test("İptal, alt süreç dahil bütün ağacı kapatır", async () => {
  assert.equal(await stopTree({ cancel: true, timeoutMs: 30_000 }), "cancelled");
});

test("Süre sınırı, alt süreç dahil bütün ağacı kapatır", async () => {
  assert.equal(await stopTree({ cancel: false, timeoutMs: 2_000 }), "timed_out");
});

test("Hatalı çıkış, bulunamayan istemci ve önceden iptal ayırt edilir", async () => {
  const options = { cwd: process.cwd(), env: createChildEnv(process.env), timeoutMs: 10_000 };
  assert.equal((await runClient(process.execPath, ["-e", "process.exit(3)"], options)).code, 3);
  assert.equal((await runClient("C:\\yok\\istemci.exe", [], options)).status, "failed");
  assert.equal((await runClient(process.execPath, [], { ...options, signal: AbortSignal.abort() })).status, "cancelled");
});
