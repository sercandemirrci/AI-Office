import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { OfficeError, type Office } from "../office/agents.ts";
import { transaction, type Mode } from "../office/database.ts";
import type { Secrets } from "../outbound/secret.ts";
import type { Files } from "../projects/files.ts";
import type { Projects } from "../projects/projects.ts";
import type { ToolRequest } from "../providers/outputs.ts";
import { setTimeout as wait } from "node:timers/promises";
import { checkEndpoint, Unauthorized, type Endpoint, type McpClient, type ToolResult } from "./client.ts";
import { LoginRequired, sameState, type Grant, type OAuth, type Pending } from "./oauth.ts";
import { anonymousOnly, diagramTool, isLocal, presetOf, presets, suggestedMode, type PresetKind, type ToolInfo } from "./presets.ts";

export type ToolMode = "sor" | "otomatik";
export type CallStatus = "pending" | "running" | "done" | "failed" | "rejected";

export type AuthKind = "yok" | "anahtar" | "oturum";

export interface ConnectionView {
  id: string;
  name: string;
  host: string;
  preset: boolean;
  // Bu bilgisayardaki program. Girdi dışarı gitmez.
  local: boolean;
  auth: AuthKind;
  // Hesapla giriş süresi dolmuş, kullanıcı yeniden giriş yapmalı.
  needsLogin: boolean;
  tools: (Pick<ToolInfo, "name" | "description"> & {
    // Yalnızca okuyan araç, kullanıcı seçerse her çağrıda sorulmadan çalışabilir.
    automatic: boolean;
  })[];
  checkedAt: string | null;
}

export interface PresetView {
  id: string;
  name: string;
  text: string;
  kind: PresetKind;
  // Bağlanınca araçların verileceği rollerin adları.
  agents: string[];
  keyHint: string | null;
  host: string;
  closed: string | null;
  connected: boolean;
}

export interface AgentTool {
  connectionId: string;
  tool: string;
  mode: ToolMode;
}

// Modele tanıtılan araç. id, bağlantı ve araç adından oluşur.
export interface ToolOffer {
  id: string;
  name: string;
  description: string;
  schema: Record<string, unknown>;
  // Hazır araçlarda ne zaman kullanılacağı.
  when: string | null;
  connectionId: string;
}

export interface CallView {
  id: string;
  stepId: string;
  agentId: string;
  connection: string;
  tool: string;
  input: string;
  reason: string;
  status: CallStatus;
  result: string | null;
  // Sonuçta geçen ve hizmetin kendi sitesine ait olan adresler.
  links: string[];
  createdAt: string;
  finishedAt: string | null;
}

interface ConnectionRow {
  id: string;
  name: string;
  url: string;
  secret: string | null;
  auth: AuthKind;
  grantId: string | null;
  tools: ToolInfo[];
  checkedAt: string | null;
}

export const maxCallsPerStep = 6;
export const maxAgentTools = 16;
const maxConnections = 20;
const maxInput = 8_000;
// Sahne tarifi dışarı gitmez ve daha uzundur.
const maxLocalInput = 60_000;
const maxStored = 20_000;
// Son sonuç geniş, öncekiler özet olarak verilir. Her tur bütün sonuçları yeniden gönderir.
const latestResult = 14_000;
const olderResult = 4_000;
const loginMs = 10 * 60_000;
const maxLogins = 5;

const callQuery = `SELECT k.id, k.connection_id AS connectionId, k.step_id AS stepId, k.agent_id AS agentId, c.name AS connection, k.tool, k.input, k.reason, k.status, k.result,
  k.created_at AS createdAt, k.finished_at AS finishedAt FROM tool_calls k JOIN mcp_connections c ON c.id = k.connection_id`;

type CallRow = Omit<CallView, "links"> & { connectionId: string };

// Yalnızca hazır listede yazan sitelerin https adresleri tıklanabilir. Diğer adresler düz metin kalır.
export function linksIn(text: string | null, pages: string[] = []): string[] {
  const found = (text ?? "").match(/https:\/\/[^\s"'<>\\)\]]+/g) ?? [];
  return [...new Set(found.map((item) => item.replace(/[.,;:!?]+$/, "")))].filter((item) => {
    if (!URL.canParse(item)) return false;
    const url = new URL(item);
    return !url.username && !url.port && pages.some((page) => url.hostname === page || url.hostname.endsWith(`.${page}`));
  }).slice(0, 5);
}

export const callsOfTask = (db: DatabaseSync, taskId: string): CallView[] =>
  (db.prepare(`${callQuery} JOIN steps s ON s.id = k.step_id WHERE s.task_id = ? ORDER BY k.rowid`).all(taskId) as unknown as CallRow[])
    .map(({ connectionId, ...call }) => ({ ...call, links: linksIn(call.result, presetOf(connectionId)?.pages) }));

const typeName = (value: unknown) => (value === null ? "null" : Array.isArray(value) ? "array" : typeof value);

// Girdi, sunucuya gitmeden önce aracın kayıtlı şemasının üst düzey alanlarıyla karşılaştırılır.
export function readInput(schema: Record<string, unknown>, text: string, limit = maxInput): Record<string, unknown> {
  const fail = (message: string): never => {
    throw new OfficeError(400, message);
  };
  if (text.length > limit) fail("Araç girdisi çok uzun.");
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    fail("Araç girdisi geçerli bir JSON nesnesi değil.");
  }
  if (typeName(input) !== "object") fail("Araç girdisi bir JSON nesnesi olmalı.");
  const given = input as Record<string, unknown>;
  const properties = typeName(schema.properties) === "object" ? (schema.properties as Record<string, { type?: unknown } | undefined>) : null;
  const required = Array.isArray(schema.required) ? schema.required.filter((item) => typeof item === "string") : [];
  const missing = required.find((name) => !Object.hasOwn(given, name));
  if (missing !== undefined) fail(`Araç girdisinde ${missing} alanı eksik.`);
  for (const [name, value] of Object.entries(given)) {
    if (!properties) break;
    if (!Object.hasOwn(properties, name)) fail(`Aracın ${name} adlı bir alanı yok.`);
    const wanted = properties[name]?.type;
    const allowed = [wanted].flat().filter((item): item is string => typeof item === "string").map((item) => (item === "integer" ? "number" : item));
    if (allowed.length > 0 && !allowed.includes(typeName(value))) fail(`Araç girdisindeki ${name} alanının türü yanlış.`);
  }
  return given;
}

// MCP istemcisi AI Office'in kendisidir. Claude Code ve Codex araçsız kalır, araç isteği burada denetlenip çalıştırılır.
export function createConnections(db: DatabaseSync, options: {
  mode: Mode; office: Office; projects: Projects; files: Files; secrets: Secrets; client: McpClient; local: McpClient; oauth: OAuth;
}) {
  const { mode, office, projects, files, secrets, client, local, oauth } = options;
  const now = () => new Date().toISOString();

  const rows = (): ConnectionRow[] =>
    db.prepare("SELECT id, name, url, secret, auth, grant_id AS grantId, tools, checked_at AS checkedAt FROM mcp_connections WHERE status = 'active' ORDER BY rowid").all()
      .map((row) => ({ ...row, tools: JSON.parse(String(row.tools)) }) as unknown as ConnectionRow);
  const getRow = (id: string): ConnectionRow => rows().find((item) => item.id === id) ?? fail(404, "MCP bağlantısı bulunamadı.");

  function fail(status: number, message: string): never {
    throw new OfficeError(status, message);
  }

  const hostOf = (url: string) => (isLocal(url) ? "bu bilgisayar" : new URL(url).host);
  function readToken(value: string | undefined): string | undefined {
    const token = value?.trim() || undefined;
    if (token && !/^[\x21-\x7e]+$/.test(token)) fail(400, "Erişim anahtarında geçersiz karakter var.");
    return token;
  }

  const show = ({ id, name, url, secret, auth, tools, checkedAt }: ConnectionRow): ConnectionView => ({
    id, name, host: hostOf(url), preset: presetOf(id) !== undefined, local: isLocal(url), auth, needsLogin: auth === "oturum" && secret === null, checkedAt,
    tools: tools.map((tool) => ({ name: tool.name, description: tool.description, automatic: tool.readOnly })),
  });

  const requireRunning = () => {
    if (db.prepare("SELECT 1 FROM settings WHERE key = 'emergency_stop'").get()) fail(409, "Tüm işlemler durduruldu. Önce kuyruğu yeniden aç.");
  };

  const clientFor = (url: string) => (isLocal(url) ? local : client);

  // Hesapsız hazır bağlantıda yalnızca bu uygulamada elle yazılmış araçlar kullanılır.
  // Hesaplı hizmette liste ve şema sunucudan gelir, bilinen araçların açıklaması buradakidir.
  async function readServerTools(id: string, endpoint: Endpoint): Promise<ToolInfo[]> {
    requireRunning();
    const found = await clientFor(endpoint.url).list(endpoint);
    const known = presetOf(id);
    const tools = !known ? found
      : known.kind === "acik" || known.kind === "yerel" ? known.tools.filter((tool) => found.some((item) => item.name === tool.name))
      : found.map((item) => ({ ...item, description: known.tools.find((tool) => tool.name === item.name)?.description ?? item.description }));
    if (tools.length === 0) fail(502, "Sunucuda kullanılabilir araç bulunamadı.");
    return tools;
  }

  interface Access { auth: AuthKind; secret: string | null; grantId: string | null }
  const open: Access = { auth: "yok", secret: null, grantId: null };

  // Hesapla yeniden giriş var olan bağlantıyı günceller ve ajanların araçlarını korur.
  function insert(id: string, name: string, url: string, access: Access, tools: ToolInfo[]) {
    transaction(db, () => {
      const again = access.auth === "oturum" && rows().some((item) => item.id === id && item.url === url && item.auth === "oturum");
      if (!again) {
        if (rows().some((item) => item.id === id || item.url === url)) fail(409, "Bu sunucu zaten bağlı.");
        if (rows().length >= maxConnections) fail(409, `En fazla ${maxConnections} MCP bağlantısı kurulabilir.`);
      }
      db.prepare(`INSERT INTO mcp_connections (id, name, url, secret, auth, grant_id, tools, status, checked_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
        ON CONFLICT (id) DO UPDATE SET name = excluded.name, url = excluded.url, secret = excluded.secret, auth = excluded.auth, grant_id = excluded.grant_id,
          tools = excluded.tools, status = 'active', checked_at = excluded.checked_at`)
        .run(id, name, url, access.secret, access.auth, access.grantId, JSON.stringify(tools), now(), now());
      if (!again) office.listAgents().forEach((agent) => suggest(agent.id, id));
    });
    return show(getRow(id));
  }

  // Hazır listenin önerdiği araçları ajana verir. Kullanıcının seçtiği kipi değiştirmez.
  function suggest(agentId: string, connectionId: string) {
    const preset = presetOf(connectionId);
    const connection = rows().find((item) => item.id === connectionId);
    const agent = office.getAgent(agentId);
    if (!preset || !connection || agent.status === "archived" || !preset.agents.some((item) => item === agent.id || item === agent.name)) return;
    const wanted = preset.suggested ?? preset.tools.map((tool) => tool.name);
    let left = maxAgentTools - Number(db.prepare("SELECT COUNT(*) AS total FROM agent_tools WHERE agent_id = ?").get(agentId)!.total);
    for (const name of wanted) {
      if (left <= 0 || !connection.tools.some((tool) => tool.name === name)) continue;
      left -= Number(db.prepare("INSERT INTO agent_tools (agent_id, connection_id, tool, mode) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING").run(agentId, connectionId, name, suggestedMode(preset)).changes);
    }
  }

  // Yenileme belirteci tek kullanımlık olabilir. Aynı bağlantının yenilemeleri sıraya girer ve hemen kaydedilir.
  const renewals = new Map<string, Promise<string>>();
  const readGrant = async (row: ConnectionRow) => JSON.parse(await secrets.reveal(row.secret!)) as Grant;

  function tokenOf(id: string, rejected?: string): Promise<string> {
    const next = (renewals.get(id) ?? Promise.resolve("")).catch(() => "").then(async () => {
      const row = getRow(id);
      if (!row.secret) return fail(409, `${row.name} için yeniden giriş yapman gerekiyor.`);
      const grant = await readGrant(row);
      if (grant.access !== rejected && (grant.expiresAt === null || grant.expiresAt - 60_000 > Date.now())) return grant.access;
      try {
        const fresh = await oauth.renew(grant);
        db.prepare("UPDATE mcp_connections SET secret = ? WHERE id = ? AND grant_id = ? AND status = 'active'").run(await secrets.protect(JSON.stringify(fresh)), id, row.grantId);
        return fresh.access;
      } catch (error) {
        if (error instanceof LoginRequired) db.prepare("UPDATE mcp_connections SET secret = NULL WHERE id = ? AND grant_id = ?").run(id, row.grantId);
        throw error;
      }
    });
    renewals.set(id, next);
    void next.catch(() => {}).finally(() => { if (renewals.get(id) === next) renewals.delete(id); });
    return next;
  }

  // Giriş reddedilen istek işlenmemiştir. Oturum bir kez yenilenip yinelenir.
  async function withAccess<T>(row: ConnectionRow, work: (endpoint: Endpoint) => Promise<T>): Promise<T> {
    if (row.auth === "yok") return work({ url: row.url });
    if (row.auth === "anahtar") return work({ url: row.url, token: await secrets.reveal(row.secret!) });
    const token = await tokenOf(row.id);
    try {
      return await work({ url: row.url, token });
    } catch (error) {
      if (!(error instanceof Unauthorized)) throw error;
      return work({ url: row.url, token: await tokenOf(row.id, token) });
    }
  }

  // Canva tasarımı sırada hazırlar. Sonucu uygulama bekler, her yoklama için modele istek gönderilmez.
  async function followJob(row: ConnectionRow, first: ToolResult, signal: AbortSignal): Promise<ToolResult> {
    const poll = "get-create-design-async-job";
    let result = first;
    if (!row.tools.some((tool) => tool.name === poll)) return result;
    const pick = (name: string) => new RegExp(`"${name}"\\s*:\\s*"?([^",}\\s]+)`).exec(result.text)?.[1];
    const job = pick("job_id");
    for (const end = Date.now() + 100_000; job && result.ok && Date.now() < end;) {
      const next = pick("continuation_token");
      if (!next || /^(completed|success|succeeded|failed|error)$/i.test(pick("status") ?? "")) break;
      await wait(Math.min(20, Math.max(2, Number(pick("wait_seconds")) || 5)) * 1_000, undefined, { signal });
      result = await withAccess(row, (endpoint) => client.call(endpoint, poll, { job_id: job, continuation_token: next }, signal));
    }
    return result;
  }

  // Çizilen şema, ajana uzun XML olarak değil projedeki dosya olarak döner.
  function readDiagram(text: string): string | null {
    const end = text.lastIndexOf("}");
    try {
      const xml = (JSON.parse(text.slice(text.indexOf("{"), end + 1)) as { xml?: unknown }).xml;
      return typeof xml === "string" && /^\s*<mxGraphModel[\s>]/.test(xml) && !xml.includes("<!") ? `<mxfile><diagram name="Şema">${xml}</diagram></mxfile>\n` : null;
    } catch {
      return null;
    }
  }

  interface Login { pending: Pending; id: string; name: string; url: string; expires: number }
  const logins = new Map<string, Login>();

  const toolsOf = (agentId: string) =>
    (db.prepare("SELECT connection_id AS connectionId, tool, mode FROM agent_tools WHERE agent_id = ? ORDER BY rowid").all(agentId) as unknown as AgentTool[])
      .flatMap((item) => {
        const connection = rows().find((row) => row.id === item.connectionId);
        const tool = connection?.tools.find((entry) => entry.name === item.tool);
        return connection && tool ? [{ connection, tool, mode: tool.readOnly ? item.mode : ("sor" as const) }] : [];
      });

  const getCall = (id: string) =>
    (db.prepare(`SELECT k.id, k.step_id AS stepId, k.agent_id AS agentId, k.connection_id AS connectionId, k.tool, k.input, k.reason, k.status,
        t.project_id AS projectId, t.id AS taskId
      FROM tool_calls k JOIN steps s ON s.id = k.step_id JOIN tasks t ON t.id = s.task_id WHERE k.id = ?`).get(id) as unknown as
      (Pick<CallView, "id" | "stepId" | "agentId" | "tool" | "input" | "reason" | "status"> & { connectionId: string; projectId: string; taskId: string }) | undefined)
      ?? fail(404, "Araç çağrısı bulunamadı.");

  // Onay istenirken, karar verilirken ve çağrı başlarken aynı koşullar yeniden denetlenir.
  function check(id: string, status: CallStatus = "pending") {
    requireRunning();
    const call = getCall(id);
    if (call.status !== status) fail(409, "Bu araç çağrısı artık geçerli değil.");
    if (!projects.requireActive(call.projectId).providerSharing) fail(409, "Bu projenin verisi paylaşıma kapalı. Araç çağrılamaz.");
    const agent = office.getAgent(call.agentId);
    const own = toolsOf(agent.id).find((item) => item.connection.id === call.connectionId && item.tool.name === call.tool);
    if (agent.status !== "active" || !own) return fail(409, `${agent.name} bu aracı artık kullanamıyor.`);
    return { call, agent, ...own };
  }

  const finish = (id: string, status: CallStatus, result: string) =>
    db.prepare("UPDATE tool_calls SET status = ?, result = ?, finished_at = ? WHERE id = ? AND status IN ('pending', 'running')").run(status, result, now(), id).changes === 1;

  return {
    overview() {
      const connections = rows();
      return {
        presets: presets.map(({ id, name, text, url, kind, agents, keyHint, closed }): PresetView => ({
          id, name, text, kind, keyHint: keyHint ?? null, host: hostOf(url), closed: closed ?? null, connected: connections.some((item) => item.id === id),
          agents: agents.map((item) => office.listAgents().find((agent) => agent.id === item)?.name ?? item),
        })),
        connections: connections.map(show),
        agents: Object.fromEntries(office.listAgents().map((agent) => [agent.id,
          toolsOf(agent.id).map(({ connection, tool, mode }): AgentTool => ({ connectionId: connection.id, tool: tool.name, mode }))])),
      };
    },

    async addPreset(id: string, given?: string): Promise<ConnectionView> {
      const preset = presetOf(id) ?? fail(404, "Hazır bağlantı bulunamadı.");
      if (preset.closed) fail(409, preset.closed);
      // Demo hesaba bağlanmaz, örnek araç listesini kullanır.
      if (mode === "demo" || preset.kind === "acik" || preset.kind === "yerel") return insert(id, preset.name, preset.url, open, await readServerTools(id, { url: preset.url }));
      if (preset.kind === "hesap") fail(409, "Bu hizmet için önce hesabınla giriş yap.");
      const token = readToken(given) ?? fail(400, "Erişim anahtarı gerekli.");
      const tools = await readServerTools(id, { url: preset.url, token });
      return insert(id, preset.name, preset.url, { auth: "anahtar", secret: await secrets.protect(token), grantId: null }, tools);
    },

    // Giriş adresini hazırlar. Parola hiçbir zaman AI Office'e girilmez.
    async login(target: { preset: string } | { connection: string } | { name: string; url: string }, redirect: string): Promise<{ address: string; host: string }> {
      if (mode === "demo") fail(409, "Demo modu hesaba bağlanmaz.");
      requireRunning();
      let wanted: Pick<Login, "id" | "name" | "url">;
      if ("preset" in target) {
        const preset = presetOf(target.preset) ?? fail(404, "Hazır bağlantı bulunamadı.");
        if (preset.closed) fail(409, preset.closed);
        if (preset.kind !== "hesap") fail(409, "Bu hizmet hesapla giriş istemiyor.");
        wanted = preset;
      } else if ("connection" in target) {
        const row = getRow(target.connection);
        if (row.auth !== "oturum") fail(409, "Bu bağlantı hesapla giriş kullanmıyor.");
        wanted = row;
      } else {
        wanted = { id: `ozel-${randomUUID().slice(0, 8)}`, name: target.name.trim() || fail(400, "Bağlantı adı boş olamaz."), url: checkEndpoint(target.url).href };
        if (anonymousOnly(new URL(wanted.url).hostname)) fail(409, "Bu sunucu yalnızca hesapsız kullanılabilir. Hesapla bağlanınca aşım faturalanabilir.");
        if (rows().some((item) => item.url === wanted.url)) fail(409, "Bu sunucu zaten bağlı.");
      }
      const { id, name, url } = wanted;
      const pending = await oauth.start(url, redirect, presetOf(id)?.scopes);
      for (const [key, item] of logins) if (item.expires < Date.now() || item.id === id) logins.delete(key);
      if (logins.size >= maxLogins) logins.delete(logins.keys().next().value!);
      logins.set(pending.state, { pending, id, name, url, expires: Date.now() + loginMs });
      return { address: pending.address, host: new URL(pending.address).host };
    },

    // Tarayıcı, hizmetin sayfasından buraya döner. state tek kullanımlıktır.
    async completeLogin(query: { code?: string; state?: string; iss?: string; error?: string }): Promise<string> {
      const key = [...logins.keys()].find((item) => sameState(item, query.state ?? "")) ?? fail(400, "Bu giriş bağlantısı geçersiz veya daha önce kullanıldı.");
      const { pending, id, name, url, expires } = logins.get(key)!;
      logins.delete(key);
      if (expires < Date.now()) fail(400, "Giriş süresi doldu. Yeniden dene.");
      if (query.error || !query.code) fail(409, "Giriş tamamlanmadı. Hizmet izin vermedi veya sen vazgeçtin.");
      requireRunning();
      const grant = await oauth.finish(pending, query.code!, query.iss);
      const tools = await readServerTools(id, { url, token: grant.access });
      insert(id, name, url, { auth: "oturum", secret: await secrets.protect(JSON.stringify(grant)), grantId: randomUUID() }, tools);
      return name;
    },

    async add(input: { name: string; url: string; token?: string }): Promise<ConnectionView> {
      if (mode === "demo") fail(409, "Demo modu dışarı bağlanmaz. Hazır bağlantıları örnek verilerle deneyebilirsin.");
      const name = input.name.trim() || fail(400, "Bağlantı adı boş olamaz.");
      const url = checkEndpoint(input.url);
      const token = readToken(input.token);
      if (token && anonymousOnly(url.hostname)) fail(409, "Bu sunucu yalnızca anahtarsız kullanılabilir. Hesapla bağlanınca aşım faturalanabilir.");
      const id = `ozel-${randomUUID().slice(0, 8)}`;
      const tools = await readServerTools(id, { url: url.href, token });
      return insert(id, name, url.href, token ? { auth: "anahtar", secret: await secrets.protect(token), grantId: null } : open, tools);
    },

    async refresh(id: string): Promise<ConnectionView> {
      const row = getRow(id);
      const tools = await withAccess(row, (endpoint) => readServerTools(id, endpoint));
      db.prepare("UPDATE mcp_connections SET tools = ?, checked_at = ? WHERE id = ? AND status = 'active'").run(JSON.stringify(tools), now(), id);
      return show(getRow(id));
    },

    // Anahtar silinir ve araçlar ajanlardan alınır. Kayıt, geçmiş çağrıların nereye gittiğini göstermek için kalır.
    remove(id: string) {
      const row = getRow(id);
      if (row.auth === "oturum" && row.secret) void readGrant(row).then(oauth.revoke).catch(() => {});
      transaction(db, () => {
        db.prepare("DELETE FROM agent_tools WHERE connection_id = ?").run(id);
        db.prepare("UPDATE mcp_connections SET status = 'removed', secret = NULL WHERE id = ?").run(id);
      });
    },

    setAgentTools(agentId: string, tools: AgentTool[]): AgentTool[] {
      if (office.getAgent(agentId).status === "archived") fail(409, "Arşivdeki ajan düzenlenemez.");
      if (tools.length > maxAgentTools) fail(400, `Bir ajana en fazla ${maxAgentTools} araç verilebilir.`);
      transaction(db, () => {
        db.prepare("DELETE FROM agent_tools WHERE agent_id = ?").run(agentId);
        for (const { connectionId, tool, mode: chosen } of tools) {
          const known = getRow(connectionId).tools.find((item) => item.name === tool) ?? fail(404, "Araç bu bağlantıda bulunamadı.");
          if (chosen === "otomatik" && !known.readOnly) fail(409, "Bu araç veri değiştirebilir. Her çağrıda sana sorulması gerekir.");
          db.prepare("INSERT INTO agent_tools (agent_id, connection_id, tool, mode) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET mode = excluded.mode").run(agentId, connectionId, tool, chosen);
        }
      });
      return toolsOf(agentId).map(({ connection, tool, mode: chosen }) => ({ connectionId: connection.id, tool: tool.name, mode: chosen }));
    },

    // Sonradan eklenen ajana, bağlı hazır araçlardan rolüne uygun olanları verir.
    welcome(agentId: string) {
      transaction(db, () => rows().forEach((row) => suggest(agentId, row.id)));
    },

    offers: (agentId: string): ToolOffer[] =>
      toolsOf(agentId).filter(({ connection }) => connection.auth === "yok" || connection.secret !== null).map(({ connection, tool }) => ({
        id: `${connection.id}/${tool.name}`, name: connection.name, description: tool.description, schema: tool.schema, when: presetOf(connection.id)?.when ?? null, connectionId: connection.id,
      })),

    // Adımda kalan çağrı hakkı.
    callsLeft: (stepId: string) => maxCallsPerStep - Number(db.prepare("SELECT COUNT(*) AS total FROM tool_calls WHERE step_id = ?").get(stepId)!.total),

    // Modelin isteğini doğrular ve kaydeder. Dışarı hiçbir şey göndermez.
    open(stepId: string, agentId: string, request: ToolRequest, reason: string) {
      const own = toolsOf(agentId).find((item) => `${item.connection.id}/${item.tool.name}` === request.arac)
        ?? fail(400, "İstenen araç bu ajana verilmemiş.");
      const input = readInput(own.tool.schema, request.girdi, isLocal(own.connection.url) ? maxLocalInput : maxInput);
      const id = randomUUID();
      db.prepare(`INSERT INTO tool_calls (id, step_id, agent_id, connection_id, tool, input, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`)
        .run(id, stepId, agentId, own.connection.id, own.tool.name, JSON.stringify(input), reason.slice(0, 500), now());
      return { id, mode: own.mode, name: own.connection.name };
    },

    pending: (stepId: string) => db.prepare("SELECT id FROM tool_calls WHERE step_id = ? AND status = 'pending'").get(stepId)?.id as string | undefined,

    prepare({ callId }: { callId: string }) {
      const { call, agent, connection, tool } = check(callId);
      return {
        projectId: call.projectId,
        target: `${connection.name} (${hostOf(connection.url)}), görev ${call.taskId.slice(0, 8)}, adım ${call.stepId.slice(0, 8)}`,
        preview: {
          title: `${agent.name}, ${connection.name} aracını kullanmak istiyor`,
          before: call.reason || "Ajan bir neden yazmadı.",
          after: `${tool.name}\n${JSON.stringify(JSON.parse(call.input), null, 2)}`,
          undo: isLocal(connection.url) ? "Girdi bu bilgisayardan çıkmaz. Reddedersen ajan işi araçsız tamamlar."
            : `${connection.auth === "yok" ? "Gönderilen metin geri alınamaz." : "İşlem kendi hesabında yapılır. Oluşturulan veya değişen kaydı hizmetin içinden sen geri alırsın."} Reddedersen ajan işi araçsız tamamlar.`,
        },
      };
    },

    version({ callId }: { callId: string }) {
      const { call, connection } = check(callId);
      // Oturum yenilenince belirteç değişir, giriş yapılan hesap değişmez.
      return JSON.stringify([call.input, connection.url, connection.auth === "oturum" ? connection.grantId : connection.secret]);
    },

    begin(id: string) {
      const { call, connection } = check(id);
      db.prepare("UPDATE tool_calls SET status = 'running' WHERE id = ?").run(id);
      return { stepId: call.stepId, taskId: call.taskId, name: connection.name };
    },

    // Sonuç hatalı da olsa kaydedilir ve ajana geri verilir. Kayıt bu sırada kapandıysa false döner.
    async run(id: string, signal: AbortSignal): Promise<boolean> {
      try {
        const { call, connection, tool } = check(id, "running");
        let result = await withAccess(connection, (endpoint) => {
          signal.throwIfAborted();
          return clientFor(connection.url).call(endpoint, tool.name, JSON.parse(call.input) as Record<string, unknown>, signal);
        });
        if (connection.id === "canva" && tool.name === "create-design") result = await followJob(connection, result, signal);
        signal.throwIfAborted();
        const keep = (name: string, content: string | Buffer, index: number) =>
          files.add({ projectId: call.projectId, taskId: call.taskId, kind: "belge", content, name, sourceKey: `arac:${id}:${index}` }).name;
        const diagram = connection.id === "drawio" && result.ok ? readDiagram(result.text) : null;
        if (diagram) {
          const name = keep(`sema-${id.slice(0, 8)}.drawio`, diagram, 0);
          return finish(id, "done", `Şema projeye kaydedildi: ${name}. app.diagrams.net adresinde ücretsiz açılıp düzenlenebilir. Teslimde dosyanın adını yaz ve şemayı Mermaid olarak da ekle.`);
        }
        const names = { png: "gorsel", jpg: "gorsel", webp: "gorsel", gif: "gorsel", glb: "model", blend: "sahne" };
        const saved = result.images.map(({ data, extension }, index) =>
          keep(`${names[extension]}-${id.slice(0, 8)}${index > 0 && names[extension] === "gorsel" ? `-${index + 1}` : ""}.${extension}`, data, index));
        // Görsel projeye kaydedildiği için sunucudaki geçici adres sonuca girmez. Hizmetin kendi sayfası kalır.
        const pages = linksIn(result.text, presetOf(connection.id)?.pages);
        const text = saved.length > 0 ? result.text.replace(/https?:\/\/\S+/g, (item) => (pages.some((page) => item.startsWith(page)) ? item : "")).trim() : result.text;
        const note = saved.map((name) => (name.startsWith("gorsel-") ? `Görsel projeye kaydedildi: ${name}. Aynı görevin HTML dosyası bu adla kullanabilir.`
          : name.startsWith("model-") ? `3D model projeye kaydedildi: ${name}.` : `Blender sahnesi projeye kaydedildi: ${name}.`));
        return finish(id, result.ok ? "done" : "failed", [...note, text].filter(Boolean).join("\n").slice(0, maxStored) || (result.ok ? "Araç boş sonuç verdi." : "Araç hata bildirdi."));
      } catch (error) {
        return finish(id, "failed", signal.aborted ? "Araç çağrısı durduruldu." : error instanceof OfficeError ? error.message : "Araç çağrısı tamamlanamadı.");
      }
    },

    refuse(id: string) {
      const call = getCall(id);
      return finish(id, "rejected", "Kullanıcı bu çağrıya izin vermedi.") ? call : null;
    },

    // Adım iptal edildiğinde veya kesildiğinde açık çağrıları kapatır.
    drop: (stepId: string, reason: string): string[] =>
      db.prepare("UPDATE tool_calls SET status = 'failed', result = ?, finished_at = ? WHERE step_id = ? AND status IN ('pending', 'running') RETURNING id")
        .all(reason, now(), stepId).map((row) => String(row.id)),

    // Sonraki model turuna eklenen metin.
    results(stepId: string): string {
      const calls = db.prepare(`${callQuery} WHERE k.step_id = ? AND k.status IN ('done', 'failed', 'rejected') ORDER BY k.rowid`).all(stepId) as unknown as CallRow[];
      const labels = { done: "tamamlandı", failed: "başarısız", rejected: "izin verilmedi" } as Record<string, string>;
      const short = (value: string, limit: number) => (value.length > limit ? `${value.slice(0, limit)}… (kısaltıldı)` : value);
      return calls.map((call, index) => {
        const last = index === calls.length - 1;
        return `[${call.connection}, ${call.tool}, ${labels[call.status]}]\nGirdi: ${short(call.input, last ? latestResult : 1_500)}\nSonuç: ${short(call.result ?? "", last ? latestResult : olderResult)}`;
      }).join("\n\n");
    },
  };
}

export type Connections = ReturnType<typeof createConnections>;
