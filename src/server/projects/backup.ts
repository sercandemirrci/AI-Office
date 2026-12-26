import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { OfficeError } from "../office/agents.ts";
import { schemaVersion, type Mode } from "../office/database.ts";
import { filePath, hashOf } from "./files.ts";
import { requirePlainPath } from "./paths.ts";
import { defaultProjectId } from "./projects.ts";

export const databaseName = "ai-office.db";
const retentionMs = 7 * 24 * 60 * 60_000;
const dailyMs = 24 * 60 * 60_000;
const mainDirectory = "ana";
const identifier = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

interface Manifest {
  format: 1;
  id: string;
  kind: "elle" | "otomatik";
  mode: Mode;
  schema: number;
  createdAt: string;
  database: { size: number; sha256: string };
  files: { id: string; projectId: string; size: number; sha256: string }[];
  // Yedek sırasında zaten eksik veya bozuk olan dosyalar.
  damaged: string[];
  counts: Counts;
}

type Counts = Record<"projects" | "tasks" | "memory" | "files", number>;

const readJson = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;
const activeFile = (root: string) => join(root, "aktif.json");
const restoreRoot = (root: string) => join(root, "geri-yukleme");
const verified = (directory: string) => join(directory, "dogrulama.json");

function writeAtomic(path: string, value: unknown) {
  const draft = `${path}.${randomUUID()}.yeni`;
  writeFileSync(draft, JSON.stringify(value, null, 2), { flush: true });
  renameSync(draft, path);
}

function countRows(db: DatabaseSync): Counts {
  const count = (table: string) => Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n);
  return { projects: count("projects"), tasks: count("tasks"), memory: count("memory_entries"), files: count("artifacts") };
}

// Kullanıcının etkinleştirdiği geri yükleme varsa onun klasörü, yoksa ana klasör.
export function activeDirectory(root: string): { id: string; path: string } {
  if (!existsSync(activeFile(root))) return { id: mainDirectory, path: root };
  const { id } = readJson<{ id: string }>(activeFile(root));
  if (id === mainDirectory) return { id, path: root };
  const path = join(restoreRoot(root), String(id));
  // Eski veriye sessizce dönülmez.
  if (!identifier.test(id) || !existsSync(verified(requirePlainPath(root, path)))) throw new Error("Etkin veri klasörü bulunamadı veya doğrulanmamış.");
  return { id, path };
}

function isPlain(root: string, path: string): boolean {
  try {
    return requirePlainPath(root, path) === path;
  } catch {
    return false;
  }
}

function fail(reason: string): never {
  throw new OfficeError(409, `Yedek doğrulanamadı: ${reason}`);
}

// Yalnızca bu işlemin az önce oluşturduğu yarım klasörü kaldırır.
function cleanOnError<T>(directory: string, work: () => T): T {
  try {
    return work();
  } catch (error) {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}

export function createBackups(db: DatabaseSync, options: { root: string; directory: string; mode: Mode }) {
  const { root, directory, mode } = options;
  const backupRoot = join(root, "yedekler");

  // Bildirimi okunamayan yedek kullanılamaz. Listeden düşer, diğer yedekler görünmeye devam eder.
  function readManifest(name: string): Manifest | null {
    try {
      const manifest = readJson<Manifest>(join(backupRoot, name, "manifest.json"));
      return manifest.id === name && Number.isFinite(Date.parse(manifest.createdAt)) ? manifest : null;
    } catch {
      return null;
    }
  }

  function list(now = Date.now()) {
    if (!existsSync(requirePlainPath(root, backupRoot))) return [];
    return readdirSync(backupRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("eksik-"))
      .flatMap((entry) => readManifest(entry.name) ?? [])
      // Süresi dolan otomatik yedek yalnızca işaretlenir. Kalıcı silme ayrı onay ister.
      .map(({ id, kind, createdAt, schema, counts, damaged }) => (
        { id, kind, createdAt, schema, counts, damaged, expired: kind === "otomatik" && now - Date.parse(createdAt) > retentionMs }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  function create(kind: Manifest["kind"] = "elle") {
    const id = randomUUID();
    const draft = requirePlainPath(root, join(backupRoot, `eksik-${id}`));
    mkdirSync(draft, { recursive: true });
    return cleanOnError(draft, () => fill(id, kind, draft));
  }

  function fill(id: string, kind: Manifest["kind"], draft: string) {
    // Tek komut, tutarlı bir anlık görüntü yazar. Yayımlanmış dosyalar değişmediği için sonradan kopyalanabilir.
    const snapshot = join(draft, databaseName);
    db.prepare("VACUUM INTO ?").run(snapshot);
    const copy = new DatabaseSync(snapshot, { readOnly: true });
    const damaged: string[] = [];
    let rows: Manifest["files"];
    let counts: Counts;
    try {
      rows = copy.prepare("SELECT id, project_id AS projectId, size, sha256 FROM artifacts ORDER BY id").all() as unknown as Manifest["files"];
      counts = countRows(copy);
    } finally {
      copy.close();
    }
    const files = rows.filter((file) => {
      const source = filePath(directory, file);
      const target = filePath(draft, file);
      if (isPlain(directory, source) && existsSync(source)) {
        mkdirSync(dirname(target), { recursive: true });
        copyFileSync(source, target);
        if (hashOf(readFileSync(target)) === file.sha256) return true;
      }
      damaged.push(file.id);
      return false;
    });
    const data = readFileSync(snapshot);
    const manifest: Manifest = {
      format: 1, id, kind, mode, schema: schemaVersion, createdAt: new Date().toISOString(),
      database: { size: data.length, sha256: hashOf(data) }, files, damaged, counts,
    };
    writeAtomic(join(draft, "manifest.json"), manifest);
    renameSync(draft, join(backupRoot, id));
    return list().find((item) => item.id === id)!;
  }

  // Yedeği ayrı klasörde açar ve doğrular. Kullanılan veri değişmez.
  function prepareRestore(backupId: string) {
    if (!list().some((item) => item.id === backupId)) throw new OfficeError(404, "Yedek bulunamadı.");
    const source = join(backupRoot, backupId);
    const manifest = readJson<Manifest>(join(source, "manifest.json"));
    if (manifest.format !== 1 || manifest.mode !== mode) fail("yedek bu çalışma moduna ait değil.");
    // Kimlikler klasör adı olur. Değiştirilmiş bir bildirim yedek klasörünün dışına çıkamaz.
    if (manifest.files.some((file) => !identifier.test(file.id) || !(file.projectId === defaultProjectId || identifier.test(file.projectId)))) {
      fail("dosya kimliği uygun değil.");
    }
    if (manifest.schema > schemaVersion) fail("yedek daha yeni bir sürüme ait.");
    if (hashOf(readFileSync(join(source, databaseName))) !== manifest.database.sha256) fail("veritabanı özeti eşleşmiyor.");

    const id = randomUUID();
    const target = requirePlainPath(root, join(restoreRoot(root), id));
    mkdirSync(target, { recursive: true });
    return cleanOnError(target, () => copyVerified(source, target, id, manifest));
  }

  function copyVerified(source: string, target: string, id: string, manifest: Manifest) {
    copyFileSync(join(source, databaseName), join(target, databaseName));
    for (const file of manifest.files) {
      const path = filePath(source, file);
      if (!isPlain(source, path) || !existsSync(path) || hashOf(readFileSync(path)) !== file.sha256) fail("bir dosyanın özeti eşleşmiyor.");
      mkdirSync(dirname(filePath(target, file)), { recursive: true });
      copyFileSync(path, filePath(target, file));
    }
    const copy = new DatabaseSync(join(target, databaseName));
    try {
      if (copy.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok") fail("veritabanı bütünlüğü bozuk.");
      if (copy.prepare("PRAGMA foreign_key_check").all().length > 0) fail("kayıt ilişkileri bozuk.");
      if (copy.prepare("PRAGMA user_version").get()?.user_version !== manifest.schema) fail("şema sürümü eşleşmiyor.");
      if (copy.prepare("SELECT value FROM settings WHERE key = 'mode'").get()?.value !== mode) fail("çalışma modu eşleşmiyor.");
      const rows = copy.prepare("SELECT id, sha256 FROM artifacts").all();
      const known = new Map(manifest.files.map((file) => [file.id, file.sha256]));
      if (rows.some((row) => known.get(String(row.id)) !== row.sha256 && !manifest.damaged.includes(String(row.id)))) fail("dosya listesi eksik.");
      if (JSON.stringify(countRows(copy)) !== JSON.stringify(manifest.counts)) fail("kayıt sayıları eşleşmiyor.");
      // Yedekten sonra tamamlanmış olabilecek işler, kullanıcı kuyruğu açana kadar yeniden başlamaz.
      copy.prepare("INSERT INTO settings (key, value) VALUES ('emergency_stop', ?) ON CONFLICT (key) DO NOTHING").run(new Date().toISOString());
    } finally {
      copy.close();
    }
    const result = { id, backupId: manifest.id, backupCreatedAt: manifest.createdAt, verifiedAt: new Date().toISOString(), counts: manifest.counts, damaged: manifest.damaged };
    writeAtomic(verified(target), result);
    return result;
  }

  function locations() {
    const restores = existsSync(requirePlainPath(root, restoreRoot(root)))
      ? readdirSync(restoreRoot(root)).filter((id) => existsSync(verified(join(restoreRoot(root), id)))).map((id) => readJson<ReturnType<typeof prepareRestore>>(verified(join(restoreRoot(root), id))))
      : [];
    const next = activeDirectory(root).id;
    const current = directory === root ? mainDirectory : directory.slice(restoreRoot(root).length + 1);
    return { current, next, restartRequired: current !== next, restores };
  }

  function requireRemovable(id: string) {
    const items = list();
    const backup = items.find((item) => item.id === id);
    if (!backup || !identifier.test(id)) throw new OfficeError(404, "Yedek bulunamadı.");
    if (items[0] === backup) throw new OfficeError(409, "En yeni yedek silinemez.");
    return backup;
  }

  return {
    list,
    create,
    requireRemovable,

    // Yarım kalan yedekleme veya onaylanmış silme listede görünmez. Kalan parça açılışta kaldırılır.
    cleanPartial() {
      if (!existsSync(requirePlainPath(root, backupRoot))) return;
      for (const entry of readdirSync(backupRoot, { withFileTypes: true })) {
        if (!entry.isDirectory() || !entry.name.startsWith("eksik-") || !identifier.test(entry.name.slice("eksik-".length))) continue;
        rmSync(join(backupRoot, entry.name), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      }
    },

    fingerprint: (id: string) => hashOf(readFileSync(join(backupRoot, requireRemovable(id).id, "manifest.json"))),

    // Yalnızca onay merkezinden çağrılır. Önce listeden düşer, yarım kalan silme geçerli yedek gibi görünmez.
    remove(id: string) {
      const removed = join(backupRoot, `eksik-${requireRemovable(id).id}`);
      renameSync(join(backupRoot, id), removed);
      rmSync(removed, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
    prepareRestore,
    locations,
    // Seçim bir sonraki açılışta uygulanır. Önceki klasör yerinde kalır ve yeniden seçilebilir.
    activate(id: string) {
      if (id !== mainDirectory && !locations().restores.some((item) => item.id === id)) throw new OfficeError(404, "Doğrulanmış geri yükleme bulunamadı.");
      writeAtomic(activeFile(root), { id });
      return locations();
    },
    ensureDaily(now = Date.now()) {
      const latest = list(now).find((item) => item.kind === "otomatik");
      if (!latest || now - Date.parse(latest.createdAt) >= dailyMs) create("otomatik");
    },
  };
}

export type Backups = ReturnType<typeof createBackups>;
