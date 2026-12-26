import assert from "node:assert/strict";
import test from "node:test";
import { createCliAdapter } from "../src/server/providers/cli.ts";

const env = { SystemRoot: "C:\\Windows", USERPROFILE: "C:\\sahte" };
const account = { type: "chatgpt", planType: "plus" };
const limits = {
  ordinaryUsageAllowed: true,
  rateLimits: {
    credits: { hasCredits: false, unlimited: false }, rateLimitReachedType: null,
    primary: { usedPercent: 10, windowDurationMins: 300, resetsAt: 1 }, secondary: null,
  },
};
const answers = {
  claude: JSON.stringify({ type: "result", is_error: false, structured_output: { ozet: "Hazır" }, usage: { input_tokens: 3, output_tokens: 4 } }),
  codex: [
    { type: "item.completed", item: { type: "agent_message", text: '{"ozet":"Hazır"}' } },
    { type: "turn.completed", usage: { input_tokens: 3, output_tokens: 4 } },
  ].map((event) => JSON.stringify(event)).join("\n"),
};

function fake(provider, { run = {}, overrides = {}, parentEnv = env } = {}) {
  const calls = [];
  const adapter = createCliAdapter(provider, parentEnv, {
    findClient: async () => "C:\\sahte\\istemci.exe",
    hasOfficialSignature: async () => true,
    readClaudeStatus: async () => ({ loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", subscriptionType: "pro" }),
    readClaudeUsage: async () => null,
    readCodexStatus: async () => ({ account, limits }),
    runClient: async (_file, args, options) => {
      const base = { status: "completed", code: 0, stderr: "", durationMs: 5, closed: true };
      if (args[0] === "--version") return { ...base, stdout: "1.0" };
      calls.push({ args, options });
      const result = { ...base, stdout: answers[provider], ...run };
      options.onOutput?.(`${result.stdout}\n`);
      return options.signal?.aborted ? { ...result, status: "cancelled" } : result;
    },
    ...overrides,
  });
  const request = (extra = {}) => ({
    provider, role: "Uzman", instruction: "Kısa yaz.", task: "Gizli olmayan görev", output: "report", attempt: 1, timeoutMs: 1_000,
    confirmation: { provider, plan: provider === "claude" ? "pro" : "plus", paidUsageOff: true, confirmedAt: Date.now() },
    ...extra,
  });
  return { adapter, calls, request };
}

for (const provider of ["claude", "codex"]) {
  test(`${provider} bağdaştırıcısı ortak sonucu üretir, görevi yalnızca giriş akışından verir`, async () => {
    const { adapter, calls, request } = fake(provider);
    const events = [];
    const result = await adapter.run(request({ onEvent: (event) => events.push(event.type) }));
    const { quota: _quota, retryAt, ...rest } = result;
    assert.equal(retryAt, null);
    assert.deepEqual(rest, {
      status: "completed", data: { ozet: "Hazır" }, detail: null, usage: { input: 3, output: 4 }, durationMs: 5, retryable: false, closed: true,
    });
    assert.deepEqual(events, ["started", "finished"]);
    assert.equal(calls.length, 1);
    assert.match(calls[0].options.input, /Gizli olmayan görev/);
    assert.doesNotMatch(calls[0].args.join(" "), /Gizli olmayan görev/);
  });

  test(`${provider} bağdaştırıcısı teyit, imza, anahtar veya durum eksikse istek göndermez`, async () => {
    const cases = [
      [fake(provider), { confirmation: undefined }],
      [fake(provider, { overrides: { hasOfficialSignature: async () => false } }), {}],
      [fake(provider, { parentEnv: { ...env, OPENAI_API_KEY: "sahte", ANTHROPIC_API_KEY: "sahte" } }), {}],
      [fake(provider, { overrides: { readClaudeStatus: async () => { throw new Error("x"); }, readCodexStatus: async () => { throw new Error("x"); } } }), {}],
    ];
    for (const [{ adapter, calls, request }, extra] of cases) {
      assert.equal((await adapter.run(request(extra))).status, "blocked");
      assert.equal(calls.length, 0);
    }
  });

  test(`${provider} bağdaştırıcısı iptal, süre sınırı ve hatalı çıkışı ayırır`, async () => {
    for (const [status, expected] of [["cancelled", "cancelled"], ["timed_out", "timed_out"], ["failed", "failed"]]) {
      const { adapter, request } = fake(provider, { run: { status } });
      assert.equal((await adapter.run(request())).status, expected);
    }
  });
}

test("Limit hatası kota bekleme durumuna çevrilir", async () => {
  const claude = fake("claude", { run: { status: "failed", stdout: JSON.stringify({ type: "result", is_error: true, result: "You've hit your usage limit" }) } });
  const codex = fake("codex", { run: { status: "failed", stdout: JSON.stringify({ type: "turn.failed", error: { message: "You've hit your usage limit." } }) } });
  assert.equal((await claude.adapter.run(claude.request())).status, "waiting_quota");
  assert.equal((await codex.adapter.run(codex.request())).status, "waiting_quota");
});

test("Kapanışı doğrulanmayan süreçten sonra yeni görev başlamaz", async () => {
  const { adapter, calls, request } = fake("claude", { run: { status: "timed_out", closed: false } });
  await adapter.run(request());
  assert.equal((await adapter.run(request())).status, "blocked");
  assert.equal(calls.length, 1);
});

test("Bağlantı durumu kotayı kaynağıyla gösterir, bilinmeyeni boş bırakır", async () => {
  const codex = await fake("codex").adapter.connect("codex");
  assert.deepEqual(codex.quota, { source: "Codex App Server", state: "open", windows: [{ usedPercent: 10, minutes: 300, resetsAt: 1000 }], resetsAt: null });
  const claude = await fake("claude").adapter.connect("claude");
  assert.equal(claude.quota, null);
  assert.deepEqual(claude.capabilities, { files: false, commands: false, cancel: true });
});

const claudeUsage = (session, weekly, extra = {}) => ({ rate_limits: {
  limits: [
    { kind: "session", percent: session, resets_at: "2030-01-01T10:00:00+00:00", scope: null },
    { kind: "weekly_all", percent: weekly, resets_at: "2030-01-05T10:00:00+00:00", scope: null },
    { kind: "weekly_scoped", percent: 100, resets_at: null, scope: { model: { display_name: "Opus" } } },
    { kind: "session", percent: "çok" },
  ],
  extra_usage: { is_enabled: false }, ...extra,
} });

test("Claude limitleri resmî istemciden okunur, okunamayan limit çalışmayı durdurmaz", async () => {
  const connect = (readClaudeUsage) => fake("claude", { overrides: { readClaudeUsage } }).adapter.connect("claude");
  assert.deepEqual((await connect(async () => claudeUsage(46, 6))).quota, {
    source: "Claude Code", state: "open", resetsAt: null,
    windows: [
      { usedPercent: 46, minutes: 300, resetsAt: Date.parse("2030-01-01T10:00:00Z") },
      { usedPercent: 6, minutes: 10_080, resetsAt: Date.parse("2030-01-05T10:00:00Z") },
      { usedPercent: 100, minutes: 10_080, resetsAt: null, name: "Opus" },
    ],
  });
  for (const answer of [null, {}, { rate_limits: null }, { rate_limits: { limits: [{}] } }]) assert.equal((await connect(async () => answer)).quota, null);
  const { adapter, request } = fake("claude", { overrides: { readClaudeUsage: async () => { throw new Error("x"); } } });
  assert.equal((await adapter.run(request())).status, "completed");
});

test("Dolu Claude limiti veya açık kullanım kredisi istek gönderilmeden durdurur", async () => {
  const run = async (usage) => {
    const { adapter, calls, request } = fake("claude", { overrides: { readClaudeUsage: async () => usage } });
    const result = await adapter.run(request());
    assert.equal(calls.length, 0);
    return result;
  };
  const full = await run(claudeUsage(100, 40));
  assert.deepEqual([full.status, full.retryAt], ["waiting_quota", Date.parse("2030-01-01T10:00:00Z")]);
  const paid = await run(claudeUsage(100, 40, { extra_usage: { is_enabled: true } }));
  assert.equal(paid.status, "blocked");
  assert.match(paid.detail, /kullanım kredileri açık/);
});

test("Çalışma sırasındaki limit olayı okunmuş yüzdeleri silmez", async () => {
  const { adapter, request } = fake("claude", {
    overrides: { readClaudeUsage: async () => claudeUsage(46, 6) },
    run: { stdout: [JSON.stringify({ type: "rate_limit_event", rate_limit_info: { status: "allowed" } }), answers.claude].join("\n") },
  });
  const { quota, status } = await adapter.run(request());
  assert.equal(status, "completed");
  assert.deepEqual(quota.windows.map((item) => item.usedPercent), [46, 6, 100]);
});

test("Codex’in ayrı model sınırı genel sınırın yanında adıyla görünür", async () => {
  const main = { ...limits.rateLimits, limitId: "codex" };
  const mini = { limitId: "x", limitName: "Hızlı model", primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: 2 }, secondary: null };
  const readCodexStatus = async () => ({ account, limits: { ...limits, rateLimits: main, rateLimitsByLimitId: { codex: main, x: mini } } });
  const { quota } = await fake("codex", { overrides: { readCodexStatus } }).adapter.connect("codex");
  assert.equal(quota.state, "open");
  assert.deepEqual(quota.windows[1], { usedPercent: 100, minutes: 300, resetsAt: 2000, name: "Hızlı model" });
  assert.equal(quota.windows.length, 2);
});

test("İstenen çıktı türüne uymayan yanıt kabul edilmez", async () => {
  const review = { karar: "ret", gerekce: "Eksik" };
  const answer = (value) => ({ run: { stdout: JSON.stringify({ type: "result", is_error: false, structured_output: value }) } });
  const ask = (value, output) => {
    const { adapter, request } = fake("claude", answer(value));
    return adapter.run(request({ output }));
  };
  assert.deepEqual((await ask(review, "review")).data, review);
  assert.equal((await ask({ ...review, karar: "belki" }, "review")).status, "failed");
  assert.equal((await ask({ soru: null, adimlar: [{ id: "a" }] }, "plan")).status, "failed");
  assert.equal((await ask({ ozet: "Hazır" }, "plan")).status, "failed");
});

test("Yalnızca geçici altyapı hatası yinelenebilir sayılır", async () => {
  const failed = async (result) => {
    const { adapter, request } = fake("claude", { run: { status: "failed", stdout: JSON.stringify({ type: "result", is_error: true, result }) } });
    return (await adapter.run(request())).retryable;
  };
  assert.equal(await failed("API Error: 529 overloaded"), true);
  assert.equal(await failed("Not logged in"), false);
  assert.equal(await failed("You've hit your usage limit"), false);
});

const claudeStream = (...events) => events.map((event) => JSON.stringify(event)).join("\n");
const init = { type: "system", subtype: "init", tools: ["StructuredOutput"], mcp_servers: [], apiKeySource: "none", fast_mode_state: "off" };
const done = { type: "result", is_error: false, structured_output: { ozet: "Hazır" }, usage: { input_tokens: 3, output_tokens: 4 }, fast_mode_state: "off" };
const limitEvent = (info) => ({ type: "rate_limit_event", rate_limit_info: info });

test("Claude akışındaki araç, anahtar, hızlı mod ve ücretli kullanım belirtisi süreci durdurur", async () => {
  const run = async (...events) => {
    const { adapter, request } = fake("claude", { run: { stdout: claudeStream(...events) } });
    return adapter.run(request());
  };
  const clean = await run(init, limitEvent({ status: "allowed", resetsAt: 1_800_000_000 }), done);
  assert.deepEqual([clean.status, clean.paidRisk ?? null], ["completed", null]);
  const risky = [
    [{ ...init, tools: ["Bash"] }, done], [{ ...init, tools: undefined }, done], [{ ...init, mcp_servers: [{ name: "x" }] }, done],
    [{ ...init, apiKeySource: "ANTHROPIC_API_KEY" }, done], [{ ...init, fast_mode_state: "on" }, done], [init, { ...done, fast_mode_state: "cooldown" }],
    [init, limitEvent({ status: "allowed", isUsingOverage: true }), done], [init, limitEvent({ status: "allowed_warning", overageEnabled: true }), done],
    [init, limitEvent({ status: "allowed", overageStatus: "allowed" }), done],
    [init, limitEvent({ status: "rejected" }), done],
  ];
  for (const events of risky) {
    const result = await run(...events);
    assert.deepEqual([result.status, result.data], ["blocked", null], JSON.stringify(events));
    assert.ok(result.paidRisk);
  }
});

test("Claude limit olayındaki açılma zamanı saniye veya milisaniye olarak okunur", async () => {
  for (const resetsAt of [1_800_000_000, 1_800_000_000_000]) {
    const stdout = claudeStream(init, limitEvent({ status: "rejected", resetsAt }), { type: "result", is_error: true, result: "Sınır" });
    const { adapter, request } = fake("claude", { run: { status: "failed", stdout } });
    const result = await adapter.run(request());
    assert.deepEqual([result.status, result.retryAt, result.quota.state], ["waiting_quota", 1_800_000_000_000, "exhausted"]);
  }
});

test("Codex kotası doluysa istek gönderilmez, bilinmiyorsa kota açık sayılmaz", async () => {
  const withLimits = (extra, rate = {}) => fake("codex", {
    overrides: { readCodexStatus: async () => ({ account, limits: { ...limits, ...extra, rateLimits: { ...limits.rateLimits, ...rate } } }) },
  });
  const full = withLimits({ ordinaryUsageAllowed: false }, { primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: 1_800_000_000 } });
  const result = await full.adapter.run(full.request());
  assert.deepEqual([result.status, result.retryAt, full.calls.length], ["waiting_quota", 1_800_000_000_000, 0]);
  const unknown = withLimits({ ordinaryUsageAllowed: null });
  assert.equal((await unknown.adapter.run(unknown.request())).status, "blocked");
  assert.equal((await unknown.adapter.connect("codex")).quota.state, "unknown");
  assert.equal(unknown.calls.length, 0);
});

test("Teyitten sonra hesap veya istemci sürümü değişirse istek gönderilmez", async () => {
  let accountId = "a";
  const { adapter, calls, request } = fake("codex", { overrides: { readCodexStatus: async () => ({ account, limits: { ...limits, accountId } }) } });
  const base = request().confirmation;
  const { account: hash, version } = await adapter.connect("codex", base);
  assert.ok(hash && !hash.includes("a|"));
  const confirmation = { ...base, account: hash, version };
  assert.equal((await adapter.run(request({ confirmation }))).status, "completed");
  assert.equal((await adapter.run(request({ confirmation: { ...confirmation, version: "0.9" } }))).status, "blocked");
  accountId = "b";
  assert.match((await adapter.run(request({ confirmation }))).detail, /hesap değişti/);
  assert.equal(calls.length, 1);
});

test("Satır sonu olmadan biten son Claude olayı da denetlenir", async () => {
  const stdout = claudeStream(init, { ...done, fast_mode_state: "on" });
  const { adapter, request } = fake("claude", {
    overrides: {
      runClient: async (_file, args, options) => {
        const output = args[0] === "--version" ? "1.0" : stdout;
        options.onOutput?.(output);
        return { status: "completed", exitCode: 0, stdout: output, stderr: "", durationMs: 1, closed: true };
      },
    },
  });
  const result = await adapter.run(request());
  assert.equal(result.status, "blocked");
  assert.match(result.paidRisk, /hızlı mod/);
});
