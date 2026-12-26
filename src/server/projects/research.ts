import type { FastifyInstance } from "fastify";
import { OfficeError } from "../office/agents.ts";
import type { Workspace } from "../workspace.ts";

const sources = ["tr", "en", "crossref"] as const;
type Source = (typeof sources)[number];
export interface Reference {
  title: string;
  url: string;
  summary: string;
}
interface Input {
  source: Source;
  query: string;
  confirmed: boolean;
}

const plain = (x: unknown, n = 400) =>
  typeof x === "string"
    ? x
        .slice(0, 2000)
        .replace(/<[^>]*>/g, "")
        .replaceAll("&amp;", "&")
        .replaceAll("&quot;", '"')
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, n)
    : "";
export function references(source: Source, data: unknown): Reference[] {
  const row = (value: unknown): Record<string, unknown> =>
    typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const result: Reference[] = [];
  const list = source === "crossref" ? row(row(data).message).items : row(data).pages;
  if (!Array.isArray(list)) throw new OfficeError(502, "Arama yanıtı okunamadı.");
  for (const raw of list.slice(0, 8)) {
    const item = row(raw);
    if (source === "crossref") {
      const doi = plain(item.DOI, 180);
      const title = Array.isArray(item.title) && plain(item.title[0], 200);
      if (!title || !/^10\.\d+\/[^\s]+$/.test(doi)) continue;
      result.push({
        title,
        url: "https://doi.org/" + doi.split("/").map(encodeURIComponent).join("/"),
        summary: [plain(item.publisher), doi].filter(Boolean).join(" · "),
      });
    } else {
      const key = plain(item.key, 240),
        title = plain(item.title, 200);
      if (!key || !title) continue;
      result.push({
        title,
        url: "https://" + source + ".wikipedia.org/wiki/" + encodeURIComponent(key),
        summary: plain(item.excerpt) || plain(item.description),
      });
    }
  }
  return result;
}

export async function searchPublic(source: Source, term: string, read: typeof fetch = fetch) {
  if (!sources.includes(source)) throw new OfficeError(400, "Kaynak geçersiz.");
  const url = new URL(
    source === "crossref"
      ? "https://api.crossref.org/works"
      : "https://" + source + ".wikipedia.org/w/rest.php/v1/search/page",
  );
  if (source === "crossref") {
    url.searchParams.set("query.bibliographic", term);
    url.searchParams.set("rows", "8");
    url.searchParams.set("select", "DOI,title,publisher");
  } else {
    url.searchParams.set("q", term);
    url.searchParams.set("limit", "8");
  }
  try {
    const response = await read(url, {
      method: "GET",
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(20000),
      headers: { Accept: "application/json", "User-Agent": "AI-Office/0.1 (interactive local research)" },
    });
    if (!response.ok || !response.body || !response.headers.get("content-type")?.includes("json")) throw Error();
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 350000) {
        await reader.cancel();
        throw Error();
      }
      chunks.push(value);
    }
    return references(source, JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } catch {
    throw new OfficeError(502, "Kaynak yanıt vermedi veya veri doğrulanamadı. Başka kaynak seçin.");
  }
}

export function registerResearch(scope: FastifyInstance, { mode, projects }: Workspace) {
  let busy = false;
  scope.post<{ Params: { projectId: string }; Body: Input }>(
    "/research",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["query", "source", "confirmed"],
          properties: {
            query: { type: "string", minLength: 2, maxLength: 180 },
            source: { enum: [...sources] },
            confirmed: { const: true },
          },
        },
      },
    },
    async ({ params, body }) => {
      projects.requireActive(params.projectId);
      const q = body.query.trim();
      if (q.length < 2) throw new OfficeError(400, "En az iki karakter yazın.");
      if (mode === "demo")
        return [
          {
            title: "Örnek kaynak · " + q,
            summary: "Sentetik araştırma örneği. İnternete istek gönderilmedi.",
            url: "https://example.org/",
          },
        ];
      if (busy) throw new OfficeError(429, "Önceki aramanın bitmesini bekleyin.");
      busy = true;
      try {
        return await searchPublic(body.source, q);
      } finally {
        busy = false;
      }
    },
  );
}
