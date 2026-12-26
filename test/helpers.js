import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "../src/server/app.ts";
import { portFor } from "../src/server/address.ts";
import { createOffice } from "../src/server/office/agents.ts";
import { openDatabase } from "../src/server/office/database.ts";
import { createDemoAdapter } from "../src/server/providers/demo.ts";
import { createSessions } from "../src/server/session.ts";
import { createEngine } from "../src/server/tasks/engine.ts";
import { createTaskViews } from "../src/server/tasks/report.ts";
import { openWorkspace } from "../src/server/workspace.ts";

const engines = new WeakMap();

export const demoFor = (_provider, scenario) => createDemoAdapter(scenario ?? undefined);

export function createTestEngine(context, db, options = {}) {
  const office = createOffice(db);
  const engine = createEngine({ db, office, adapterFor: demoFor, ...options, limits: { retryDelayMs: 20, ...options.limits } });
  engines.set(db, engine);
  return { office, engine, view: (id) => createTaskViews(db, office).getTask("genel", id) };
}

export async function until(check, label = "koşul") {
  for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 5))) {
    const value = await check();
    if (value) return value;
  }
  throw new Error(`Zaman aşımı: ${label}`);
}

export function tempFile(context) {
  const folder = mkdtempSync(join(tmpdir(), "ai-office-test-"));
  context.after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return join(folder, "veri", "ai-office.db");
}

export function openTemp(context, mode = "demo") {
  // Kapatma, klasör silmeden önce çalışsın diye tek kancada yapılır.
  const folder = mkdtempSync(join(tmpdir(), "ai-office-test-"));
  const db = openDatabase(join(folder, "ai-office.db"), mode);
  context.after(async () => {
    await engines.get(db)?.close();
    if (db.isOpen) db.close();
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  return db;
}

export function tempFolder(context) {
  return join(tempFile(context), "..", "..");
}

// Kapanış, geçici klasör silinmeden önce ters sırayla çalışsın diye açık alanlar tek yerde tutulur.
export function openTempWorkspace(context, { root, mode = "demo", ...options } = {}) {
  const folder = root ?? mkdtempSync(join(tmpdir(), "ai-office-test-"));
  const workspace = openWorkspace({ root: folder, mode, ...options });
  context.after(async () => {
    await workspace.close();
    if (!root) rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  return workspace;
}

export function openServer(context, mode = "demo", options = {}) {
  const workspace = openTempWorkspace(context, { mode, ...options });
  const sessions = createSessions(mode);
  const app = createServer({ workspace, sessions });
  const host = `127.0.0.1:${portFor(mode)}`;
  const cookie = sessions.open(sessions.issueTicket()).split(";")[0];
  const login = { cookie, "x-csrf-token": sessions.csrfOf(cookie) };
  const call = (method, url, payload, headers = {}) =>
    app.inject({ method, url, payload, headers: { host, ...login, ...headers } });
  // Oturum başlığı eklemeden istek gönderir.
  const bare = (method, url, payload, headers = {}) => app.inject({ method, url, payload, headers: { host, ...headers } });
  return { app, workspace, sessions, login, call, bare, host, engine: workspace.engine };
}

// Eski şemada güncel uygulama koduna ihtiyaç duymadan ikinci bir sürüm hazırla.
export function seedLegacyAgent(db) {
  db.exec(`INSERT INTO agent_versions (agent_id, version, name, department_id, expertise, instruction, provider, permissions, created_at)
    SELECT agent_id, 2, name, department_id, 'Koordinasyon', instruction, provider, permissions, created_at
    FROM agent_versions WHERE agent_id='genel-mudur' AND version=1;
    UPDATE agents SET current_version=2 WHERE id='genel-mudur';`);
}
