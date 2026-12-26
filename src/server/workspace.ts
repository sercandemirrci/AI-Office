import { guestAfter } from "./projects/rooms.ts";
import { createRemoval } from "./projects/removal.ts";
import { createApprovals } from "./approvals/approvals.ts";
import { createChanges } from "./changes.ts";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createOffice } from "./office/agents.ts";
import { createOutbound } from "./outbound/outbound.ts";
import { createConnections } from "./mcp/connections.ts";
import { createDemoMcp, createMcpClient, type McpClient } from "./mcp/client.ts";
import { createOAuth, type OAuth } from "./mcp/oauth.ts";
import { presets } from "./mcp/presets.ts";
import { createBlender } from "./local/blender.ts";
import { windowsSecrets, type Secrets } from "./outbound/secret.ts";
import { openDatabase, type Mode } from "./office/database.ts";
import { createRuns } from "./office/runs.ts";
import { activeDirectory, createBackups, databaseName } from "./projects/backup.ts";
import { createFiles } from "./projects/files.ts";
import { createMemory } from "./projects/memory.ts";
import { createProjects } from "./projects/projects.ts";
import { indexTask, searchDocuments, terms } from "./projects/search.ts";
import type { ProviderAdapter } from "./providers/adapter.ts";
import { createDemoAdapter, type DemoScenario } from "./providers/demo.ts";
import type { Provider } from "./providers/policy.ts";
import { createGuard, type Guard } from "./quota/guard.ts";
import { createNotifications } from "./schedule/notifications.ts";
import { createScheduler } from "./schedule/scheduler.ts";
import { createEngine, type EngineOptions } from "./tasks/engine.ts";
import { createTaskViews, reportText } from "./tasks/report.ts";

export interface WorkspaceOptions extends Pick<EngineOptions, "limits" | "processes"> {
  // Bu modun kök klasörü. Gerçek ve demo kökleri ayrıdır.
  root: string;
  mode: Mode;
  // Gerçek modun istemcileri. Demo modunda kullanılmaz.
  adapters?: Record<Provider, ProviderAdapter>;
  // Yalnızca testlerde demo bağdaştırıcısının yerine geçer.
  adapterFor?: EngineOptions["adapterFor"];
  // Demo adımlarının süresi. Panelde ilerleme izlenebilsin diye uygulama başlangıcında verilir.
  demoDelayMs?: number;
  // Yalnızca testlerde Windows şifrelemesinin ve bekleme süresinin yerine geçer.
  secrets?: Secrets;
  sendTimeoutMs?: number;
  mcp?: McpClient;
  oauth?: OAuth;
  blender?: McpClient;
}

const providerNames: Record<Provider, string> = { claude: "Claude Code", codex: "Codex" };

// Bir çalışma modunun veritabanını, dosyalarını, hafızasını ve görev motorunu birlikte açar.
export function openWorkspace({ root, mode, adapters, demoDelayMs = 0, secrets = windowsSecrets, sendTimeoutMs, mcp, oauth, blender, ...engineOptions }: WorkspaceOptions) {
  const demo = createDemoAdapter();
  mkdirSync(root, { recursive: true });
  const directory = activeDirectory(root).path;
  const db = openDatabase(join(directory, databaseName), mode);
  const office = createOffice(db);
  const projects = createProjects(db);
  const memory = createMemory(db, office, projects);
  const files = createFiles(db, directory);
  const views = createTaskViews(db, office);
  const backups = createBackups(db, { root, directory, mode });
  const changes = createChanges();
  const notifications = createNotifications(db, changes.touch);
  const outbound = createOutbound(db, { mode, projects, secrets, timeoutMs: sendTimeoutMs });
  const sample = createDemoMcp((url) => presets.find((item) => item.url === url)?.tools ?? []);
  const connections = createConnections(db, {
    mode, office, projects, files, secrets, oauth: oauth ?? createOAuth(),
    client: mcp ?? (mode === "demo" ? sample : createMcpClient()),
    // Demo bu bilgisayardaki programı da başlatmaz.
    local: blender ?? (mode === "demo" ? sample : createBlender(directory)),
  });
  const approvals = createApprovals(db, {
    removal: createRemoval(db, files, directory), office, files, backups, outbound, notifications,
    toolCalls: {
      prepare: connections.prepare, version: connections.version,
      apply({ callId }) {
        engine.approveCall(callId);
        return "Araç çağrısı başlatıldı.";
      },
      rejected: ({ callId }) => engine.refuseCall(callId),
    },
  });
  let daily: NodeJS.Timeout | undefined;
  let guard: Guard;

  // Görevin her sonuçlanışı tek rapor dosyası üretir. Anahtar, çökme sonrası yinelemeyi önler.
  function archiveReport(taskId: string) {
    const row = db.prepare("SELECT project_id AS projectId, finished_at AS finishedAt FROM tasks WHERE id = ? AND kind = 'task'").get(taskId);
    if (!row?.finishedAt) return;
    const projectId = String(row.projectId);
    const sourceKey = `rapor:${taskId}:${row.finishedAt}`;
    if (files.has(sourceKey)) return;
    const content = reportText(views.getTask(projectId, taskId));
    files.add({ projectId, taskId, kind: "rapor", name: `rapor-${taskId.slice(0, 8)}.md`, content, sourceKey });
  }

  function warn(message: string, error: unknown) {
    console.error(message, error instanceof Error ? error.message : "bilinmeyen hata");
  }

  const engine = createEngine({
    db,
    office,
    adapterFor: (provider, scenario) =>
      mode === "demo" ? createDemoAdapter((scenario ?? "basarili") as DemoScenario, demoDelayMs) : adapters?.[provider] ?? null,
    permit: (provider, origin) => guard.take(provider, origin),
    ...engineOptions,
    tools: {
      ...connections,
      ask: (callId) => void approvals.request("arac_cagrisi", { callId }),
      withdraw: (ids) => ids.forEach((callId) => approvals.withdraw("arac_cagrisi", { callId }, "Görev adımı kapandı.")),
    },
    hooks: {
      touched: changes.touch,
      changed(taskId) {
        indexTask(db, taskId);
        notifications.taskChanged(taskId);
      },
      providerChanged(provider, change, reason) {
        // Hesap engeli zaten bekleyen görevle bildirilir.
        if (change === "connection") return;
        const kind = ({ quota: "kota", paid: "ucret", open: "kota_acik" } as const)[change];
        notifications.add({ key: `saglayici:${provider}:${randomUUID()}`, kind, subject: providerNames[provider], text: reason });
      },
      spoke: (taskId, stepId, text) => guestAfter(db, office, taskId, stepId, text),
      context: memory.contextFor,
      observed: (provider, result) => guard.observed(provider, result.quota, result.paidRisk),
      finished(taskId) {
        try {
          archiveReport(taskId);
        } catch (error) {
          // Eksik rapor bir sonraki açılışta yeniden üretilir.
          warn("Teslim raporu dosyası yazılamadı:", error);
        }
      },
    },
  });

  guard = createGuard({
    db,
    adapters: mode === "demo" || !adapters ? { claude: demo, codex: demo } : adapters,
    onOpen: engine.openProvider,
    onQuotaClosed: engine.closeQuota,
    quotaPause: engine.quotaPause,
    touched: changes.touch,
  });

  const scheduler = createScheduler(db, { engine, office, projects, notifications });

  function backupDaily() {
    try {
      backups.ensureDaily();
    } catch (error) {
      warn("Günlük yedek alınamadı:", error);
    }
  }

  return {
    db, mode, directory, office, projects, memory, files, views, backups, engine, guard, changes, approvals,
    notifications, scheduler, outbound, connections,
    runs: createRuns(db, office),

    search(projectId: string, query: string) {
      projects.get(projectId);
      return searchDocuments(db, projectId, terms(query.slice(0, 200)));
    },

    // Kuyruğu durdurur ve bekleyen onayları geçersiz kılar.
    stopAll() {
      engine.emergencyStop();
      outbound.abort();
      approvals.invalidate("Acil durdurma uygulandı.");
    },

    async start() {
      approvals.start();
      outbound.start();
      const moved = files.reconcile();
      if (moved > 0) console.error(`${moved} kayıtsız dosya inceleme klasörüne taşındı.`);
      // Kuyruk açılmadan önceki durum yedeklenir.
      try {
        backups.cleanPartial();
      } catch (error) {
        warn("Yarım kalan yedek kaldırılamadı:", error);
      }
      backupDaily();
      daily = setInterval(backupDaily, 60 * 60_000);
      daily.unref();
      db.prepare("SELECT id FROM tasks WHERE finished_at IS NOT NULL").all().forEach((task) => archiveReport(String(task.id)));
      await engine.start();
      scheduler.start();
      guard.schedule("codex");
    },

    async close() {
      clearInterval(daily);
      guard.close();
      scheduler.close();
      outbound.abort();
      await approvals.settled();
      await engine.close();
      if (db.isOpen) db.close();
    },

  };
}

export type Workspace = ReturnType<typeof openWorkspace>;
