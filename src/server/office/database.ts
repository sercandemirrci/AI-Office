import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { indexTask } from "../projects/search.ts";
import { imagePreset, imageTool, presets, readyPresets, suggestedMode } from "../mcp/presets.ts";
import { departments, roles } from "./catalog.ts";
import { specialists, wasStandard } from "./playbooks.ts";

export type Mode = "gercek" | "demo";

type Migration = (db: DatabaseSync, now: string) => void;

const migrations: Migration[] = [
  (db, now) => {
    db.exec(`
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE TABLE departments (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        position INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE agents (
        id TEXT PRIMARY KEY,
        position INTEGER NOT NULL,
        current_version INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled', 'archived')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (id, current_version) REFERENCES agent_versions (agent_id, version) DEFERRABLE INITIALLY DEFERRED
      ) STRICT;
      CREATE TABLE agent_versions (
        agent_id TEXT NOT NULL REFERENCES agents (id) DEFERRABLE INITIALLY DEFERRED,
        version INTEGER NOT NULL CHECK (version > 0),
        name TEXT NOT NULL,
        department_id TEXT NOT NULL REFERENCES departments (id),
        expertise TEXT NOT NULL,
        instruction TEXT NOT NULL,
        provider TEXT NOT NULL CHECK (provider IN ('claude', 'codex')),
        permissions TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (agent_id, version)
      ) STRICT;
      CREATE TRIGGER agent_versions_no_update BEFORE UPDATE ON agent_versions
        BEGIN SELECT RAISE(ABORT, 'Ajan sürümü değiştirilemez'); END;
      CREATE TRIGGER agent_versions_no_delete BEFORE DELETE ON agent_versions
        BEGIN SELECT RAISE(ABORT, 'Ajan sürümü silinemez'); END;
      CREATE TABLE runs (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        agent_version INTEGER NOT NULL,
        provider TEXT NOT NULL,
        adapter TEXT NOT NULL,
        model TEXT NOT NULL,
        task TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN
          ('running', 'completed', 'failed', 'cancelled', 'timed_out', 'waiting_quota', 'blocked', 'interrupted')),
        summary TEXT,
        detail TEXT,
        input_tokens INTEGER,
        output_tokens INTEGER,
        duration_ms INTEGER,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        FOREIGN KEY (agent_id, agent_version) REFERENCES agent_versions (agent_id, version)
      ) STRICT;
      CREATE INDEX runs_agent ON runs (agent_id, started_at);
      CREATE TABLE events (
        run_id TEXT NOT NULL REFERENCES runs (id),
        sequence INTEGER NOT NULL,
        type TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (run_id, sequence)
      ) STRICT;
    `);
    const addDepartment = db.prepare(
      "INSERT INTO departments (id, name, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    );
    departments.forEach((item, index) => addDepartment.run(item.id, item.name, index + 1, now, now));
    const addAgent = db.prepare(
      "INSERT INTO agents (id, position, current_version, created_at, updated_at) VALUES (?, ?, 1, ?, ?)",
    );
    const addVersion = db.prepare(
      `INSERT INTO agent_versions (agent_id, version, name, department_id, expertise, instruction, provider, permissions, created_at)
       VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?)`,
    );
    roles.forEach((item, index) => {
      addAgent.run(item.id, index + 1, now, now);
      addVersion.run(
        item.id, item.name, item.departmentId, item.expertise, item.instruction, item.provider,
        JSON.stringify(item.permissions), now,
      );
    });
  },
  (db, now) => {
    db.exec(`
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE tasks (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects (id),
        request TEXT NOT NULL,
        clarification TEXT,
        assignment TEXT NOT NULL CHECK (assignment IN ('direct', 'auto')),
        priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 3),
        status TEXT NOT NULL,
        scenario TEXT,
        request_key TEXT UNIQUE,
        active_ms INTEGER NOT NULL DEFAULT 0,
        budget_ms INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        finished_at TEXT
      ) STRICT;
      CREATE TABLE steps (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL REFERENCES tasks (id),
        key TEXT NOT NULL,
        position INTEGER NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('plan', 'work')),
        phase TEXT NOT NULL DEFAULT 'work' CHECK (phase IN ('work', 'review')),
        agent_id TEXT NOT NULL,
        agent_version INTEGER NOT NULL,
        reviewer_id TEXT REFERENCES agents (id),
        goal TEXT NOT NULL,
        acceptance TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 3),
        estimated_minutes INTEGER NOT NULL,
        permissions TEXT NOT NULL,
        writes TEXT NOT NULL,
        review INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('waiting', 'queued', 'running', 'reviewing', 'waiting_user', 'waiting_quota',
          'waiting_connection', 'interrupted', 'completed', 'failed', 'cancelled', 'blocked')),
        detail TEXT,
        needs_answer INTEGER NOT NULL DEFAULT 0,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL,
        draft TEXT,
        feedback TEXT,
        output TEXT,
        output_version INTEGER NOT NULL DEFAULT 0,
        queued_at INTEGER NOT NULL,
        not_before INTEGER NOT NULL DEFAULT 0,
        UNIQUE (task_id, key),
        FOREIGN KEY (agent_id, agent_version) REFERENCES agent_versions (agent_id, version)
      ) STRICT;
      CREATE INDEX steps_status ON steps (status);
      CREATE TABLE task_dependencies (
        step_id TEXT NOT NULL REFERENCES steps (id),
        depends_on TEXT NOT NULL REFERENCES steps (id),
        PRIMARY KEY (step_id, depends_on),
        CHECK (step_id <> depends_on)
      ) STRICT;
      CREATE TABLE task_events (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id TEXT NOT NULL REFERENCES tasks (id),
        step_id TEXT REFERENCES steps (id),
        type TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX task_events_task ON task_events (task_id, sequence);
      ALTER TABLE runs ADD COLUMN step_id TEXT REFERENCES steps (id);
      ALTER TABLE runs ADD COLUMN kind TEXT NOT NULL DEFAULT 'work';
      ALTER TABLE runs ADD COLUMN pid INTEGER;
      ALTER TABLE runs ADD COLUMN spawned_at INTEGER;
      ALTER TABLE runs ADD COLUMN timeout_ms INTEGER NOT NULL DEFAULT 0;
      CREATE INDEX runs_step ON runs (step_id, started_at);
      -- Birincil anahtar, sağlayıcı başına tek aktif denemeyi veritabanında da zorunlu kılar.
      CREATE TABLE provider_slots (
        provider TEXT PRIMARY KEY CHECK (provider IN ('claude', 'codex')),
        run_id TEXT NOT NULL UNIQUE REFERENCES runs (id)
      ) STRICT;
      CREATE TABLE provider_pauses (
        provider TEXT PRIMARY KEY CHECK (provider IN ('claude', 'codex')),
        reason TEXT NOT NULL
      ) STRICT;
      CREATE TABLE file_locks (
        project_id TEXT NOT NULL REFERENCES projects (id),
        path TEXT NOT NULL,
        step_id TEXT NOT NULL REFERENCES steps (id),
        PRIMARY KEY (project_id, path)
      ) STRICT;
    `);
    db.prepare("INSERT INTO projects (id, name, created_at, updated_at) VALUES ('genel', 'Genel', ?, ?)").run(now, now);
  },
  (db) => {
    db.exec(`
      ALTER TABLE projects ADD COLUMN description TEXT NOT NULL DEFAULT '';
      ALTER TABLE projects ADD COLUMN provider_sharing INTEGER NOT NULL DEFAULT 1 CHECK (provider_sharing IN (0, 1));
      CREATE TABLE memory_entries (
        id TEXT PRIMARY KEY,
        project_id TEXT REFERENCES projects (id),
        agent_id TEXT REFERENCES agents (id),
        source_task_id TEXT REFERENCES tasks (id),
        kind TEXT NOT NULL CHECK (kind IN ('tercih', 'standart', 'karar', 'belge', 'ders')),
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        sensitivity TEXT NOT NULL CHECK (sensitivity IN ('normal', 'gizli')),
        status TEXT NOT NULL CHECK (status IN ('active', 'archived')),
        version INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX memory_project ON memory_entries (project_id, updated_at);
      CREATE TABLE memory_versions (
        entry_id TEXT NOT NULL REFERENCES memory_entries (id),
        version INTEGER NOT NULL,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        sensitivity TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (entry_id, version)
      ) STRICT;
      CREATE TRIGGER memory_versions_no_update BEFORE UPDATE ON memory_versions
        BEGIN SELECT RAISE(ABORT, 'Hafıza sürümü değiştirilemez'); END;
      CREATE TRIGGER memory_versions_no_delete BEFORE DELETE ON memory_versions
        BEGIN SELECT RAISE(ABORT, 'Hafıza sürümü silinemez'); END;
      CREATE TABLE artifacts (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects (id),
        task_id TEXT REFERENCES tasks (id),
        kind TEXT NOT NULL CHECK (kind IN ('belge', 'rapor')),
        name TEXT NOT NULL,
        version INTEGER NOT NULL,
        size INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
        source_key TEXT UNIQUE,
        created_at TEXT NOT NULL,
        UNIQUE (project_id, name, version)
      ) STRICT;
      CREATE TABLE search_documents (
        id INTEGER PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('memory', 'task', 'file')),
        ref_id TEXT NOT NULL,
        project_id TEXT REFERENCES projects (id),
        title TEXT NOT NULL,
        excerpt TEXT NOT NULL,
        UNIQUE (kind, ref_id)
      ) STRICT;
      CREATE VIRTUAL TABLE search_index USING fts5 (title, body, tokenize = "unicode61 remove_diacritics 0", prefix = '2 3');
    `);
    db.prepare("SELECT id FROM tasks").all().forEach((task) => indexTask(db, String(task.id)));
  },
  (db) => {
    db.exec(`
      ALTER TABLE tasks ADD COLUMN origin TEXT NOT NULL DEFAULT 'user' CHECK (origin IN ('user', 'schedule'));
      ALTER TABLE provider_pauses ADD COLUMN kind TEXT NOT NULL DEFAULT 'quota' CHECK (kind IN ('quota', 'connection', 'paid'));
      ALTER TABLE provider_pauses ADD COLUMN retry_at INTEGER;
      CREATE TABLE quota_observations (
        provider TEXT PRIMARY KEY CHECK (provider IN ('claude', 'codex')),
        source TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('open', 'exhausted', 'unknown')),
        windows TEXT NOT NULL,
        resets_at INTEGER,
        observed_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE provider_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider TEXT NOT NULL,
        type TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX runs_provider ON runs (provider, started_at);
    `);
  },
  (db) => {
    db.exec(`
      ALTER TABLE tasks ADD COLUMN kind TEXT NOT NULL DEFAULT 'task' CHECK (kind IN ('task', 'chat'));
      CREATE INDEX tasks_project ON tasks (project_id, kind, created_at);
      CREATE TABLE approvals (
        id TEXT PRIMARY KEY,
        project_id TEXT REFERENCES projects (id),
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        target_version TEXT NOT NULL,
        payload TEXT NOT NULL,
        preview TEXT NOT NULL,
        digest TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'applied', 'rejected', 'expired', 'failed')),
        result TEXT,
        created_at TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        decided_at TEXT
      ) STRICT;
    `);
  },
  (db) => {
    db.exec(`
      CREATE TABLE schedules (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects (id),
        request TEXT NOT NULL,
        agent_id TEXT REFERENCES agents (id),
        priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 3),
        review INTEGER NOT NULL,
        scenario TEXT,
        rule TEXT NOT NULL,
        zone TEXT NOT NULL,
        catch_up INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'archived')),
        next_at INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX schedules_due ON schedules (status, next_at);
      -- Birincil anahtar, planlanan her zaman için tek kayıt olmasını veritabanında da zorunlu kılar.
      CREATE TABLE schedule_runs (
        schedule_id TEXT NOT NULL REFERENCES schedules (id),
        planned_at INTEGER NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('started', 'caught_up', 'missed', 'skipped', 'failed')),
        task_id TEXT UNIQUE REFERENCES tasks (id),
        detail TEXT,
        created_at TEXT NOT NULL,
        PRIMARY KEY (schedule_id, planned_at)
      ) STRICT;
      CREATE TABLE notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_key TEXT NOT NULL UNIQUE,
        kind TEXT NOT NULL,
        project_id TEXT REFERENCES projects (id),
        task_id TEXT REFERENCES tasks (id),
        subject TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        read_at TEXT
      ) STRICT;
      CREATE INDEX notifications_unread ON notifications (read_at) WHERE read_at IS NULL;
      -- secret, Windows hesabına bağlı şifrelenmiş adrestir.
      CREATE TABLE channels (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        secret TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('active', 'removed')),
        created_at TEXT NOT NULL
      ) STRICT;
      -- Bir onay en fazla bir gönderim üretir.
      CREATE TABLE sends (
        id TEXT PRIMARY KEY,
        approval_id TEXT NOT NULL UNIQUE REFERENCES approvals (id),
        channel_id TEXT NOT NULL REFERENCES channels (id),
        project_id TEXT NOT NULL REFERENCES projects (id),
        task_id TEXT NOT NULL REFERENCES tasks (id),
        text TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'failed', 'unknown')),
        detail TEXT,
        created_at TEXT NOT NULL
      ) STRICT;
    `);
  },
  (db) => {
    // Görev listesi ve son teslimler panelde her değişiklikte okunur. Süreleri geçmişle birlikte büyümemelidir.
    db.exec("CREATE INDEX steps_task_status ON steps (task_id, status); CREATE INDEX runs_finished ON runs (finished_at);");
  },
  (db) => db.exec(`
    CREATE TABLE studio (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      version INTEGER NOT NULL, message TEXT NOT NULL, files TEXT NOT NULL, created TEXT NOT NULL,
      PRIMARY KEY(project_id, version)
    ) STRICT;
    CREATE TABLE coaching (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      agent_id TEXT NOT NULL REFERENCES agents(id),
      mentor TEXT REFERENCES agents(id), style TEXT NOT NULL, version INTEGER NOT NULL,
      PRIMARY KEY(project_id, agent_id), CHECK(mentor IS NULL OR mentor <> agent_id)
    ) STRICT;
    CREATE TABLE sessions_board (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL, members TEXT NOT NULL, format TEXT NOT NULL, cards TEXT NOT NULL,
      version INTEGER NOT NULL, updated TEXT NOT NULL
    ) STRICT;
    CREATE TABLE discussion_rounds (
      session_id TEXT NOT NULL REFERENCES sessions_board(id) ON DELETE CASCADE,
      task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
      question TEXT NOT NULL, ballot TEXT NOT NULL
    ) STRICT;
  `),
  (db) => db.exec(`
    ALTER TABLE agent_versions ADD COLUMN inference TEXT;
    ALTER TABLE runs ADD COLUMN effort TEXT;
  `),
  (db, now) => {
    db.exec(`
      -- secret, Windows hesabına bağlı şifrelenmiş erişim anahtarıdır.
      CREATE TABLE mcp_connections (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        secret TEXT,
        tools TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('active', 'removed')),
        checked_at TEXT,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE agent_tools (
        agent_id TEXT NOT NULL REFERENCES agents (id),
        connection_id TEXT NOT NULL REFERENCES mcp_connections (id),
        tool TEXT NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('sor', 'otomatik')),
        PRIMARY KEY (agent_id, connection_id, tool)
      ) STRICT;
      CREATE TABLE tool_calls (
        id TEXT PRIMARY KEY,
        step_id TEXT NOT NULL REFERENCES steps (id),
        agent_id TEXT NOT NULL REFERENCES agents (id),
        connection_id TEXT NOT NULL REFERENCES mcp_connections (id),
        tool TEXT NOT NULL,
        input TEXT NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'done', 'failed', 'rejected')),
        result TEXT,
        created_at TEXT NOT NULL,
        finished_at TEXT
      ) STRICT;
      CREATE INDEX tool_calls_step ON tool_calls (step_id);
    `);
    // Görsel aracı tasarım ekibine hazır gelir. Her çağrıda kullanıcıya sorulduğu için kendiliğinden veri göndermez.
    const image = presets.find((item) => item.id === imagePreset)!;
    db.prepare("INSERT INTO mcp_connections (id, name, url, tools, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)")
      .run(image.id, image.name, image.url, JSON.stringify(image.tools), now);
    for (const id of ["ui-ux-designer", "grafik-tasarimci", "marka-yoneticisi"]) {
      db.prepare("INSERT INTO agent_tools (agent_id, connection_id, tool, mode) SELECT id, ?, ?, 'sor' FROM agents WHERE id = ?").run(image.id, imageTool, id);
    }
    upgradePrompts(db, now);
  },
  (db, now) => {
    db.exec(`
      -- oturum: secret, hesapla girişte alınan belirteçleri şifreli taşır. grant_id her girişte değişir.
      ALTER TABLE mcp_connections ADD COLUMN auth TEXT NOT NULL DEFAULT 'yok' CHECK (auth IN ('yok', 'anahtar', 'oturum'));
      ALTER TABLE mcp_connections ADD COLUMN grant_id TEXT;
      UPDATE mcp_connections SET auth = 'anahtar' WHERE secret IS NOT NULL;
    `);
    // Hesap istemeyen araçlar uygun ajanlara hazır gelir. Dışarı veri gönderen araçlar her çağrıda sorar.
    // Kullanıcının önceden kaldırdığı bağlantı geri gelmez.
    const agents = db.prepare("SELECT a.id, v.name FROM agents a JOIN agent_versions v ON v.agent_id = a.id AND v.version = a.current_version").all();
    for (const preset of readyPresets) {
      db.prepare("INSERT INTO mcp_connections (id, name, url, tools, status, created_at) VALUES (?, ?, ?, ?, 'active', ?) ON CONFLICT DO NOTHING")
        .run(preset.id, preset.name, preset.url, JSON.stringify(preset.tools), now);
    }
    for (const agent of agents) giveReadyTools(db, String(agent.id), String(agent.name));
    upgradePrompts(db, now);
  },
];

function giveReadyTools(db: DatabaseSync, id: string, name: string) {
  for (const preset of readyPresets) {
    if (!preset.agents.some((item) => item === id || item === name)) continue;
    for (const tool of preset.tools) {
      db.prepare(`INSERT INTO agent_tools (agent_id, connection_id, tool, mode) SELECT ?, id, ?, ? FROM mcp_connections WHERE id = ? AND status = 'active' ON CONFLICT DO NOTHING`)
        .run(id, tool.name, suggestedMode(preset), preset.id);
    }
  }
}

// Yeni gerçek kurulumda 20 role eklenen uzman. Var olan veritabanına eklenmez, böylece kullanıcının ekibi değişmez.
export const starterSpecialist = { id: "3d-teknik-sanatci", name: "3D Teknik Sanatçı" };

function addStarterSpecialist(db: DatabaseSync, now: string) {
  const { id, name } = starterSpecialist;
  const item = specialists.find((specialist) => specialist.name === name)!;
  db.prepare(`INSERT INTO agents (id, position, current_version, created_at, updated_at)
    VALUES (?, (SELECT MAX(position) + 1 FROM agents), 1, ?, ?)`).run(id, now, now);
  db.prepare(
    `INSERT INTO agent_versions (agent_id, version, name, department_id, expertise, instruction, provider, permissions, created_at)
     VALUES (?, 1, ?, ?, ?, ?, ?, '[]', ?)`,
  ).run(id, name, item.departmentId, item.expertise, item.instruction, item.provider, now);
  giveReadyTools(db, id, name);
}

// Kullanıcının değiştirmediği eski varsayılanlar güncel uzmanlık talimatına geçer. Değiştirilen alan olduğu gibi kalır, eski sürüm geçmişte durur.
function upgradePrompts(db: DatabaseSync, now: string) {
  const agents = db.prepare(`SELECT a.id, v.* FROM agents a JOIN agent_versions v ON v.agent_id = a.id AND v.version = a.current_version`).all();
  for (const agent of agents) {
    const standard = roles.find((item) => item.id === agent.id) ?? specialists.find((item) => item.name === agent.name);
    if (!standard) continue;
    const instruction = agent.instruction === standard.summary || wasStandard(String(agent.instruction)) ? standard.instruction : String(agent.instruction);
    const expertise = "legacyExpertise" in standard && agent.expertise === standard.legacyExpertise ? standard.expertise : String(agent.expertise);
    if (instruction === agent.instruction && expertise === agent.expertise) continue;
    const version = Number(agent.version) + 1;
    db.prepare(
      `INSERT INTO agent_versions (agent_id, version, name, department_id, expertise, instruction, provider, permissions, created_at, inference)
       SELECT agent_id, ?, name, department_id, ?, ?, provider, permissions, ?, inference FROM agent_versions WHERE agent_id = ? AND version = ?`,
    ).run(version, expertise, instruction, now, agent.id!, agent.version!);
    db.prepare("UPDATE agents SET current_version = ?, updated_at = ? WHERE id = ?").run(version, now, agent.id!);
    // Henüz başlamamış adımlar bu geçiş yüzünden yeniden onay istemez.
    db.prepare(`UPDATE steps SET agent_version = ? WHERE agent_id = ? AND agent_version = ?
      AND status IN ('waiting', 'queued', 'waiting_quota', 'waiting_connection', 'blocked')`).run(version, agent.id!, agent.version!);
  }
}

export const schemaVersion = migrations.length;

export function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

// target yalnızca eski şemadan geçişi sınamak için verilir.
export function openDatabase(file: string, mode: Mode, target = migrations.length): DatabaseSync {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file, { timeout: 1_000 });
  try {
    // Özel kilit, aynı profilin ikinci bir örnek tarafından açılmasını engeller.
    db.exec("PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    transaction(db, () => {
      const version = Number(db.prepare("PRAGMA user_version").get()?.user_version ?? 0);
      if (version > target) throw new Error("Veritabanı daha yeni bir AI Office sürümüyle oluşturulmuş.");
      const now = new Date().toISOString();
      migrations.slice(version, target).forEach((migrate) => migrate(db, now));
      if (version === 0 && target === migrations.length && mode === "gercek") addStarterSpecialist(db, now);
      db.exec(`PRAGMA user_version = ${target}`);
      db.prepare("INSERT INTO settings (key, value) VALUES ('mode', ?) ON CONFLICT (key) DO NOTHING").run(mode);
      const stored = db.prepare("SELECT value FROM settings WHERE key = 'mode'").get()?.value;
      if (stored !== mode) throw new Error("Gerçek ve demo verisi birbirinin yerine açılamaz.");
      // Önceki süreçten açık kalan denemenin sonucu bilinmez, tamamlanmış sayılmaz.
      db.prepare("UPDATE runs SET status = 'interrupted', finished_at = ? WHERE status = 'running'").run(now);
    });
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
