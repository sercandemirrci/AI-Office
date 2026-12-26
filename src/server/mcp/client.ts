import { crc32, deflateSync } from "node:zlib";
import { OfficeError } from "../office/error.ts";
import { paidReason, type ToolInfo } from "./presets.ts";

// Streamable HTTP üzerinden çalışan en küçük MCP istemcisi. Program başlatmaz, yönlendirme izlemez.
// https://modelcontextprotocol.io/specification/2025-06-18/basic/transports

export interface Endpoint {
  url: string;
  token?: string;
}

type ImageExtension = "png" | "jpg" | "webp" | "gif";
// Uzak sunucudan yalnızca görsel kabul edilir. Model dosyalarını bu bilgisayardaki Blender üretir.
export interface ToolFile {
  data: Buffer;
  extension: ImageExtension | "glb" | "blend";
}

export interface ToolResult {
  ok: boolean;
  text: string;
  images: ToolFile[];
}

export interface McpClient {
  list(endpoint: Endpoint, signal?: AbortSignal): Promise<ToolInfo[]>;
  call(endpoint: Endpoint, tool: string, input: Record<string, unknown>, signal?: AbortSignal): Promise<ToolResult>;
}

const protocol = "2025-06-18";
const supported = new Set(["2025-06-18", "2025-03-26", "2024-11-05"]);
const maxBytes = 24 * 1024 * 1024;
const maxImageBytes = 8 * 1024 * 1024;
const maxImages = 4;
const maxTools = 60;
// Şema dosyası gibi uzun sonuçlar bağlantı katmanında işlenir, ajana giden metin orada kısaltılır.
const maxResultText = 200_000;
const maxDescription = 900;

// Sunucu giriş istedi. Çağrı işlenmemiştir, oturum yenilenip yeniden denenebilir.
export class Unauthorized extends OfficeError {}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const fail = (message: string, status = 502): never => {
  throw new OfficeError(status, message);
};
const plain = (value: unknown, limit: number) =>
  typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, limit) : "";

// Yalnızca https adresleri ve bu bilgisayardaki sunucular. Yerel ağdaki aygıtlara istek gönderilmez.
export function checkEndpoint(address: string): URL {
  const url = URL.canParse(address.trim()) ? new URL(address.trim()) : fail("Adres geçerli değil.", 400);
  if (url.username || url.password || url.hash) fail("Adreste kullanıcı adı, parola veya # bölümü olamaz.", 400);
  if (/(key|token|secret|password)=/i.test(url.search)) fail("Anahtarı adrese değil, erişim anahtarı alanına yaz.", 400);
  const local = url.protocol === "http:" && url.hostname === "127.0.0.1";
  if (!local && url.protocol !== "https:") fail("Adres https:// ile veya bu bilgisayar için http://127.0.0.1 ile başlamalı.", 400);
  if (!local && (/^[\d.]+$/.test(url.hostname) || url.hostname.startsWith("[") || !url.hostname.includes(".") || /\.(local|localhost|internal|lan|home)$/i.test(url.hostname))) {
    fail("Yerel ağdaki adresler eklenemez.", 400);
  }
  const reason = paidReason(url.hostname);
  if (reason) fail(reason, 409);
  return url;
}

// Bildirilen türe değil, dosyanın ilk baytlarına bakılır. SVG betik taşıyabildiği için kabul edilmez.
export function imageType(data: Buffer): ImageExtension | null {
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "jpg";
  if (data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP") return "webp";
  return /^GIF8[79]a$/.test(data.toString("latin1", 0, 6)) ? "gif" : null;
}

// Saklanabilen ikili dosyalar: görseller, GLB modeli ve Blender sahnesi.
export function binaryType(data: Buffer): ToolFile["extension"] | null {
  const head = data.toString("latin1", 0, 10);
  return imageType(data) ?? (head.startsWith("glTF") ? "glb" : /^BLENDER(\d\d)?[-_]/.test(head) && data.includes(0) ? "blend" : null);
}

export function readTools(value: unknown): ToolInfo[] {
  if (!isObject(value) || !Array.isArray(value.tools)) return fail("Sunucunun araç listesi okunamadı.");
  return value.tools.slice(0, maxTools).flatMap((item): ToolInfo[] => {
    if (!isObject(item) || typeof item.name !== "string" || !/^[\w.-]{1,100}$/.test(item.name)) return [];
    const schema = isObject(item.inputSchema) && JSON.stringify(item.inputSchema).length <= 20_000 ? item.inputSchema : { type: "object" };
    return [{ name: item.name, description: plain(item.description, maxDescription), schema, readOnly: isObject(item.annotations) && item.annotations.readOnlyHint === true }];
  });
}

export function readResult(value: unknown): ToolResult {
  if (!isObject(value) || !Array.isArray(value.content)) return fail("Aracın yanıtı okunamadı.");
  const texts: string[] = [];
  const images: ToolFile[] = [];
  for (const block of value.content) {
    if (!isObject(block)) continue;
    if (block.type === "text") texts.push(plain(block.text, maxResultText));
    if (block.type === "resource" && isObject(block.resource)) texts.push(plain(block.resource.text, maxResultText));
    if (block.type === "resource_link") texts.push(plain(block.uri, 1_000));
    if (block.type === "image" && typeof block.data === "string" && images.length < maxImages) {
      const data = Buffer.from(block.data, "base64");
      const extension = data.length <= maxImageBytes ? imageType(data) : null;
      if (extension) images.push({ data, extension });
      else texts.push("Desteklenmeyen veya çok büyük bir görsel atlandı.");
    }
  }
  if (texts.length === 0 && isObject(value.structuredContent)) texts.push(plain(JSON.stringify(value.structuredContent), maxResultText));
  return { ok: value.isError !== true, text: texts.filter(Boolean).join("\n").slice(0, maxResultText), images };
}

export function createMcpClient(options: { read?: typeof fetch; listTimeoutMs?: number; callTimeoutMs?: number } = {}): McpClient {
  const { read = fetch, listTimeoutMs = 25_000, callTimeoutMs = 120_000 } = options;

  // Sunucu akışı açık tutabilir. Beklenen yanıt gelince okuma bırakılır.
  async function answer(response: Response, id: number): Promise<Json> {
    const stream = response.headers.get("content-type")?.includes("text/event-stream") ?? false;
    const reader = response.body?.getReader();
    if (!reader) return fail("Sunucu boş yanıt verdi.");
    const decoder = new TextDecoder();
    let size = 0;
    let rest = "";
    let data = "";
    const match = (body: string): Json | null => {
      try {
        const messages: unknown = JSON.parse(body);
        return [messages].flat().find((item): item is Json => isObject(item) && item.id === id && ("result" in item || "error" in item)) ?? null;
      } catch {
        return null;
      }
    };
    try {
      for (;;) {
        const { done, value } = await reader.read();
        size += value?.byteLength ?? 0;
        if (size > maxBytes) return fail("Sunucunun yanıtı çok büyük.");
        rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
        if (stream) {
          const lines = rest.split(/\r?\n/);
          rest = done ? "" : lines.pop()!;
          for (const line of done ? [...lines, ""] : lines) {
            if (line.startsWith("data:")) data += line.slice(5).trimStart();
            if (line !== "") continue;
            const found = match(data);
            data = "";
            if (found) return found;
          }
        }
        if (done) return (stream ? null : match(rest)) ?? fail("Sunucu beklenen yanıtı vermedi.");
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
  }

  async function session<T>(endpoint: Endpoint, timeoutMs: number, signal: AbortSignal | undefined, work: (ask: (method: string, params: Json) => Promise<unknown>) => Promise<T>): Promise<T> {
    const url = checkEndpoint(endpoint.url);
    const limit = AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]);
    let next = 0;
    const headers: Record<string, string> = {
      "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(endpoint.token && { Authorization: `Bearer ${endpoint.token}` }),
    };
    const post = async (message: Json) => {
      const response = await read(url, { method: "POST", redirect: "manual", credentials: "omit", signal: limit, headers, body: JSON.stringify({ jsonrpc: "2.0", ...message }) });
      if (response.ok) return response;
      await response.body?.cancel().catch(() => {});
      if (response.status === 402) return fail("Sunucu ücret istedi. 0 TL kuralı nedeniyle bağlantı kapatıldı.", 402);
      if (response.status === 401 || response.status === 403) throw new Unauthorized(502, endpoint.token ? "Sunucu girişi veya erişim anahtarını kabul etmedi." : "Sunucu giriş istiyor. Hesapla giriş yap veya erişim anahtarı ekle.");
      if (response.status === 429) return fail("Sunucunun ücretsiz kullanım sınırı doldu. Daha sonra yeniden dene.");
      if (response.status >= 300 && response.status < 400) return fail("Sunucu başka bir adrese yönlendirdi. İstek oraya gönderilmedi.");
      return fail(`Sunucu isteği kabul etmedi (HTTP ${response.status}).`);
    };
    const ask = async (method: string, params: Json) => {
      const id = ++next;
      const response = await post({ id, method, params });
      const session = response.headers.get("mcp-session-id");
      if (session) headers["Mcp-Session-Id"] = session;
      const message = await answer(response, id);
      if (isObject(message.error)) fail(`Sunucu hata bildirdi: ${plain(message.error.message, 200) || "bilinmiyor"}`);
      return message.result;
    };
    try {
      const hello = await ask("initialize", { protocolVersion: protocol, capabilities: {}, clientInfo: { name: "mcp-client", version: "1.0.0" } });
      const version = isObject(hello) ? String(hello.protocolVersion) : "";
      if (!supported.has(version)) fail("Sunucunun MCP sürümü desteklenmiyor.");
      headers["MCP-Protocol-Version"] = version;
      await (await post({ method: "notifications/initialized" })).body?.cancel().catch(() => {});
      return await work(ask);
    } catch (error) {
      if (error instanceof OfficeError) throw error;
      if (signal?.aborted) return fail("Araç çağrısı durduruldu.", 409);
      return fail(limit.aborted ? "Sunucu süresinde yanıt vermedi." : "Sunucuya bağlanılamadı.");
    } finally {
      if (headers["Mcp-Session-Id"]) void read(url, { method: "DELETE", redirect: "manual", headers, signal: AbortSignal.timeout(5_000) }).then((response) => response.body?.cancel()).catch(() => {});
    }
  }

  return {
    list: (endpoint, signal) => session(endpoint, listTimeoutMs, signal, async (ask) => readTools(await ask("tools/list", {}))),
    call: (endpoint, tool, input, signal) => session(endpoint, callTimeoutMs, signal, async (ask) => readResult(await ask("tools/call", { name: tool, arguments: input }))),
  };
}

// Demo için küçük bir gün batımı. Dosya taşımamak için kodla çizilir.
export function samplePicture(width = 320, height = 200): Buffer {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sun = Math.hypot(x - width / 2, y - height * 0.55) < height * 0.2;
      const hill = y > height * (0.72 + 0.06 * Math.sin(x / 34));
      const t = y / height;
      rows.set(hill ? [24, 78, 84] : sun ? [255, 214, 120] : [90 + 150 * t, 110 + 40 * t, 170 - 60 * t], y * (width * 3 + 1) + 1 + x * 3);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

// Demo ağa çıkmaz. Hazır listedeki tanımları döner ve küçük bir örnek görsel üretir.
export function createDemoMcp(tools: (url: string) => ToolInfo[]): McpClient {
  return {
    list: async (endpoint) => tools(endpoint.url),
    call: async (_endpoint, tool, input) => ({
      ok: true,
      text: "mermaid" in input ? JSON.stringify({ xml: '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" value="Demo" vertex="1" parent="1"><mxGeometry width="120" height="60" as="geometry"/></mxCell></root></mxGraphModel>' })
        : `Demo sonucu. ${tool} gerçekten çalıştırılmadı. Girdi: ${JSON.stringify(input).slice(0, 200)}`,
      images: "prompt" in input || "objects" in input ? [{ data: samplePicture(), extension: "png" }] : [],
    }),
  };
}
