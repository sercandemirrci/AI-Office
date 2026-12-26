import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { OfficeError } from "../office/error.ts";
import { checkEndpoint } from "./client.ts";

// Hesapla giriş. Parola AI Office'e gelmez, kullanıcı hizmetin kendi sayfasında onay verir.
// https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization

export interface Grant {
  issuer: string;
  tokenUrl: string;
  revokeUrl: string | null;
  resource: string;
  clientId: string;
  clientSecret: string | null;
  access: string;
  refresh: string | null;
  // Milisaniye. Sunucu bildirmediyse null.
  expiresAt: number | null;
}

export interface Pending extends Pick<Grant, "issuer" | "tokenUrl" | "revokeUrl" | "resource" | "clientId" | "clientSecret"> {
  address: string;
  state: string;
  verifier: string;
  redirect: string;
  // Sunucu, yanıtta kendini tanıtacağını bildirdiyse eksik iss kabul edilmez.
  namesIssuer: boolean;
}

// Oturum yenilenemez. Kullanıcının yeniden giriş yapması gerekir.
export class LoginRequired extends OfficeError {}

type Json = Record<string, unknown>;
const maxBytes = 256 * 1024;
const timeoutMs = 20_000;
const fail = (message: string, status = 502): never => {
  throw new OfficeError(status, message);
};
const text = (value: unknown) => (typeof value === "string" && value.length <= 16_000 ? value : null);
const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);
const noSupport = "Sunucu bu uygulamanın hesapla girişini desteklemiyor.";

// Hizmetin izin sayfasında görünür. Kullanıcıya veya projeye ait bilgi taşımaz.
export const clientName = "Local MCP client";

export function sameState(left: string, right: string): boolean {
  const [a, b] = [Buffer.from(left), Buffer.from(right)];
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createOAuth({ read = fetch, now = Date.now }: { read?: typeof fetch; now?: () => number } = {}) {
  // Uzak bir sunucu, giriş adresi olarak bu bilgisayarı veya şifresiz bir adresi gösteremez.
  function endpoint(value: unknown, server: URL): URL {
    const url = checkEndpoint(text(value) ?? fail(noSupport));
    return url.protocol === server.protocol ? url : fail("Sunucunun giriş adresi güvenli değil.");
  }

  async function ask(url: URL, init: RequestInit = {}): Promise<{ status: number; body: Json; headers: Headers }> {
    let response: Response;
    try {
      response = await read(url, { redirect: "manual", credentials: "omit", signal: AbortSignal.timeout(timeoutMs), ...init, headers: { Accept: "application/json", ...init.headers } });
    } catch {
      return fail("Giriş sunucusuna bağlanılamadı.");
    }
    const chunks: Buffer[] = [];
    let size = 0;
    const reader = response.body?.getReader();
    try {
      for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
        size += part.value.byteLength;
        if (size > maxBytes) return fail("Giriş sunucusunun yanıtı çok büyük.");
        chunks.push(Buffer.from(part.value));
      }
    } catch (error) {
      if (error instanceof OfficeError) throw error;
      return fail("Giriş sunucusunun yanıtı okunamadı.");
    } finally {
      await reader?.cancel().catch(() => {});
    }
    let body: unknown;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      body = null;
    }
    return { status: response.status, body: typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Json) : {}, headers: response.headers };
  }

  const wellKnown = (base: URL, name: string) => new URL(`/.well-known/${name}${base.pathname.replace(/\/$/, "")}`, base.origin);

  async function readDocument(candidates: URL[]): Promise<Json | null> {
    for (const url of candidates) {
      const { status, body } = await ask(url);
      if (status === 200 && Object.keys(body).length > 0) return body;
    }
    return null;
  }

  async function discover(server: URL) {
    const hello = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "mcp-client", version: "1.0.0" } } };
    const probe = await ask(server, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify(hello) });
    if (probe.status !== 401 && probe.status !== 403) fail(probe.status === 200 ? "Bu sunucu giriş istemiyor. Anahtarsız olarak bağla." : `Sunucu giriş bilgisi vermedi (HTTP ${probe.status}).`, 409);
    const named = probe.headers.get("www-authenticate")?.match(/resource_metadata="([^"]+)"/)?.[1];
    const resource = await readDocument([...(named ? [endpoint(named, server)] : []), wellKnown(server, "oauth-protected-resource"), new URL("/.well-known/oauth-protected-resource", server.origin)]);
    if (resource && text(resource.resource) && new URL(String(resource.resource)).origin !== server.origin) fail("Sunucunun giriş bilgisi başka bir adrese ait.");
    const issuer = endpoint(strings(resource?.authorization_servers)[0] ?? server.origin, server);
    const about = await readDocument([wellKnown(issuer, "oauth-authorization-server"), new URL(`${issuer.pathname.replace(/\/$/, "")}/.well-known/openid-configuration`, issuer.origin)]) ?? fail(noSupport);
    const known = text(about.issuer) ?? fail(noSupport);
    if (known.replace(/\/$/, "") !== issuer.href.replace(/\/$/, "")) fail("Giriş sunucusunun kimliği doğrulanamadı.");
    if (!strings(about.code_challenge_methods_supported).includes("S256")) fail("Giriş sunucusu gerekli korumayı (PKCE) desteklemiyor.");
    return { resource: text(resource?.resource) ?? server.href, scopes: strings(resource?.scopes_supported), issuer: known, about };
  }

  function readTokens(status: number, body: Json, previous: Omit<Grant, "access" | "refresh" | "expiresAt"> & { refresh: string | null }): Grant {
    const access = text(body.access_token);
    if (status !== 200 || !access || !/^[\x21-\x7e]+$/.test(access) || (body.token_type !== undefined && String(body.token_type).toLowerCase() !== "bearer")) {
      if (body.error === "invalid_grant" || body.error === "invalid_client") throw new LoginRequired(409, "Oturumun süresi doldu. MCP bağlantılarından yeniden giriş yap.");
      return fail(`Giriş tamamlanamadı (HTTP ${status}).`);
    }
    const { issuer, tokenUrl, revokeUrl, resource, clientId, clientSecret } = previous;
    const seconds = Number(body.expires_in);
    return {
      issuer, tokenUrl, revokeUrl, resource, clientId, clientSecret, access, refresh: text(body.refresh_token) ?? previous.refresh,
      expiresAt: Number.isFinite(seconds) && seconds > 0 ? now() + seconds * 1_000 : null,
    };
  }

  const form = (fields: Record<string, string | null>) => ({
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(Object.entries(fields).filter((item): item is [string, string] => item[1] !== null)).toString(),
  });

  return {
    // Uygulamayı sunucuya kaydeder ve kullanıcının açacağı giriş adresini hazırlar. Hesaba henüz erişim yoktur.
    async start(address: string, redirect: string, wanted: string[] = []): Promise<Pending> {
      const server = checkEndpoint(address);
      const { resource, scopes, issuer, about } = await discover(server);
      const authorize = endpoint(about.authorization_endpoint, server);
      const tokenUrl = endpoint(about.token_endpoint, server).href;
      const revokeUrl = about.revocation_endpoint ? endpoint(about.revocation_endpoint, server).href : null;
      const methods = strings(about.token_endpoint_auth_methods_supported);
      const method = methods.includes("none") || methods.length === 0 ? "none" : methods.includes("client_secret_post") ? "client_secret_post" : fail(noSupport);
      const registered = await ask(endpoint(about.registration_endpoint, server), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client_name: clientName, redirect_uris: [redirect], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: method }),
      });
      const clientId = text(registered.body.client_id);
      if (registered.status < 200 || registered.status > 299 || !clientId) return fail("Sunucu bu bilgisayardaki uygulamaların bağlanmasına izin vermiyor.", 409);
      const scope = (wanted.length > 0 ? wanted.filter((item) => scopes.length === 0 || scopes.includes(item)) : scopes).join(" ");
      const verifier = randomBytes(48).toString("base64url");
      const state = randomBytes(32).toString("base64url");
      for (const [name, value] of Object.entries({
        response_type: "code", client_id: clientId, redirect_uri: redirect, state, resource, ...(scope && { scope }),
        code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
      })) authorize.searchParams.set(name, value);
      return {
        address: authorize.href, state, verifier, redirect, issuer, tokenUrl, revokeUrl, resource, clientId, clientSecret: text(registered.body.client_secret),
        namesIssuer: about.authorization_response_iss_parameter_supported === true,
      };
    },

    async finish(pending: Pending, code: string, issuer: string | undefined): Promise<Grant> {
      if (issuer === undefined ? pending.namesIssuer : issuer !== pending.issuer) fail("Yanıt beklenen giriş sunucusundan gelmedi.", 409);
      const { status, body } = await ask(new URL(pending.tokenUrl), form({
        grant_type: "authorization_code", code, redirect_uri: pending.redirect, client_id: pending.clientId, client_secret: pending.clientSecret, code_verifier: pending.verifier, resource: pending.resource,
      }));
      return readTokens(status, body, { ...pending, refresh: null });
    },

    async renew(grant: Grant): Promise<Grant> {
      if (!grant.refresh) throw new LoginRequired(409, "Oturumun süresi doldu. MCP bağlantılarından yeniden giriş yap.");
      const { status, body } = await ask(new URL(grant.tokenUrl), form({
        grant_type: "refresh_token", refresh_token: grant.refresh, client_id: grant.clientId, client_secret: grant.clientSecret, resource: grant.resource,
      }));
      return readTokens(status, body, grant);
    },

    // Bağlantı kaldırılınca hizmetteki izin de kapatılmaya çalışılır. Başarısız olması kaldırmayı engellemez.
    async revoke(grant: Grant): Promise<void> {
      if (!grant.revokeUrl) return;
      await ask(new URL(grant.revokeUrl), form({ token: grant.refresh ?? grant.access, client_id: grant.clientId, client_secret: grant.clientSecret })).catch(() => {});
    },
  };
}

export type OAuth = ReturnType<typeof createOAuth>;
