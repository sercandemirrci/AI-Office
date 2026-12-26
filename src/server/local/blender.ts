import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { OfficeError } from "../office/error.ts";
import type { McpClient, ToolFile } from "../mcp/client.ts";
import { hasSignature } from "../providers/clients.ts";
import { createChildEnv } from "../providers/policy.ts";
import { runClient } from "../providers/process.ts";
import { blenderTool, readScene } from "./scene.ts";

const maxFileBytes = 8 * 1024 * 1024;
const timeoutMs = 150_000;
const missing = "Blender bu bilgisayarda bulunamadı. blender.org adresinden ücretsiz kurup yeniden dene.";

// Derlenmiş uygulama da kaynaktaki betiği kullanır.
function scriptPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return [join(here, "blender.py"), join(here, "..", "..", "..", "src", "server", "local", "blender.py")].find((path) => existsSync(path))
    ?? fail("Blender betiği bulunamadı. Uygulamayı yeniden kur.");
}

function fail(message: string, status = 409): never {
  throw new OfficeError(status, message);
}

function folders(root: string | undefined, pattern: RegExp): string[] {
  if (!root || !existsSync(root)) return [];
  return readdirSync(root).filter((name) => pattern.test(name)).sort((a, b) => b.localeCompare(a, "en", { numeric: true })).map((name) => join(root, name, "blender.exe"));
}

export function findBlender(env: NodeJS.ProcessEnv = process.env): string | null {
  return [
    ...folders(env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs", "Blender"), /^blender-\d/i),
    ...folders(env.ProgramFiles && join(env.ProgramFiles, "Blender Foundation"), /^Blender \d/i),
  ].find((file) => existsSync(file)) ?? null;
}

// Blender'ı MCP aracı gibi sunar. Ağ kullanmaz, model kod yazmaz. Aynı anda tek sahne çalışır.
export function createBlender(root: string, options: { find?: () => string | null } = {}): McpClient {
  const { find = findBlender } = options;
  const workspace = join(root, "blender");
  let trusted: { file: string; stamp: number } | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  async function locate(env: NodeJS.ProcessEnv): Promise<string> {
    const file = find() ?? fail(missing);
    const stamp = statSync(file).mtimeMs;
    if (trusted?.file !== file || trusted.stamp !== stamp) {
      if (!await hasSignature("Blender Foundation", file, env)) fail("Blender dosyasının imzası doğrulanamadı. Çalıştırılmadı.");
      trusted = { file, stamp };
    }
    return file;
  }

  async function render(input: unknown, signal?: AbortSignal) {
    const scene = readScene(input);
    const env = createChildEnv(process.env);
    const file = await locate(env);
    const folder = join(workspace, randomUUID());
    mkdirSync(folder, { recursive: true });
    try {
      const script = join(folder, "blender.py");
      copyFileSync(scriptPath(), script);
      writeFileSync(join(folder, "sahne.json"), JSON.stringify(scene));
      const result = await runClient(file, [
        "--background", "--factory-startup", "--disable-autoexec", "--offline-mode", "--python-exit-code", "1", "--python", script, "--", folder,
      ], { cwd: folder, env, timeoutMs, signal });
      if (result.status === "cancelled") return fail("Araç çağrısı durduruldu.");
      if (result.status === "timed_out") return fail("Blender süresinde bitiremedi. Parça sayısını veya görüntü boyutunu azalt.");
      const report = join(folder, "sonuc.json");
      if (result.status !== "completed" || !existsSync(report)) {
        const reason = result.stderr.trim().split(/\r?\n/).filter((line) => /Error:/.test(line)).at(-1);
        return fail(`Blender sahneyi kuramadı${reason ? `: ${reason.slice(0, 300)}` : "."}`);
      }
      const facts = JSON.parse(readFileSync(report, "utf8")) as { objects: number; triangles: number; materials: number; size: number[]; low: number[]; high: number[]; seconds: number; version: string };
      const images: ToolFile[] = [];
      const skipped: string[] = [];
      for (const [name, extension] of [["goruntu.png", "png"], ["model.glb", "glb"], ["sahne.blend", "blend"]] as const) {
        const path = join(folder, name);
        if (!existsSync(path)) continue;
        if (statSync(path).size > maxFileBytes) skipped.push(extension);
        else images.push({ data: readFileSync(path), extension });
      }
      return {
        ok: true, images,
        text: [
          `${scene.title}: ${facts.objects} parça, ${facts.triangles} üçgen, ${facts.materials} malzeme.`,
          `Ölçü (x, y, z): ${facts.size.join(" × ")} m. Sınırlar: ${facts.low.join(", ")} ile ${facts.high.join(", ")} arası.`,
          `Blender ${facts.version}, ${scene.width} × ${scene.height}, ${scene.quality}, görüntü ${facts.seconds} saniyede alındı.`,
          skipped.length > 0 && `8 MB sınırını aştığı için kaydedilmedi: ${skipped.join(", ")}.`,
          "Görüntüyü göremezsin. Ölçü ve sınırları tarifinle karşılaştır, görüntüyü kullanıcı değerlendirir.",
        ].filter(Boolean).join("\n"),
      };
    } finally {
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }

  return {
    async list() {
      await locate(createChildEnv(process.env));
      return [blenderTool];
    },
    call(_endpoint, _tool, input, signal) {
      const next = queue.then(() => signal?.aborted ? fail("Araç çağrısı durduruldu.") : render(input, signal));
      queue = next.catch(() => {});
      return next;
    },
  };
}
