import {registerResearch} from "./projects/research.ts";
import { registerStudio } from "./projects/studio.ts";
import { registerRooms } from "./projects/rooms.ts";
import { growth, saveProfile, styles, type Profile } from "./projects/growth.ts";
import { projectZip } from "./projects/delivery.ts";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { host, loginPath, portFor } from "./address.ts";
import { OfficeError, type AgentChanges, type AgentFields, type AgentStatus, type Department } from "./office/agents.ts";
import { permissions, type Permission } from "./office/permissions.ts";
import type { SendRequest } from "./outbound/outbound.ts";
import { channelKinds, maxTextBytes, type ChannelKind, type TargetInput } from "./outbound/targets.ts";
import { binaryType } from "./mcp/client.ts";
import { maxAgentTools, type AgentTool } from "./mcp/connections.ts";
import { standardOf, specialists } from "./office/playbooks.ts";
import { promptParts, type PromptUse } from "./office/prompt.ts";
import { plannerId } from "./tasks/plan.ts";
import { maxFileCharacters } from "./projects/files.ts";
import { memoryKinds, sensitivities, type MemoryEntry, type MemoryFields, type NewMemory } from "./projects/memory.ts";
import type { ProjectChanges } from "./projects/projects.ts";
import type { Connection } from "./providers/adapter.ts";
import { demoScenarios } from "./providers/demo.ts";
import type { Provider } from "./providers/policy.ts";
import { maxRuns } from "./quota/guard.ts";
import type { Rule } from "./schedule/rule.ts";
import type { ScheduleFields, ScheduleStatus } from "./schedule/scheduler.ts";
import type { Sessions } from "./session.ts";
import { defaultLimits, type NewTask, type Revision } from "./tasks/engine.ts";
import type { Workspace } from "./workspace.ts";

export interface ServerOptions {
  workspace: Workspace;
  sessions: Sessions;
  // Yalnızca testlerde boş bir bağlantı noktası kullanmak için.
  port?: number;
  webRoot?: string;
  extraOrigins?: string[];
}

const label = (maxLength: number) => ({ type: "string", minLength: 1, maxLength });
const inference = {
  type: "object", properties: { model: label(48), effort: label(16) },
  required: ["model", "effort"], additionalProperties: false,
};
const agentFields = {
  name: label(80),
  departmentId: label(64),
  expertise: label(200),
  instruction: label(4_000),
  provider: { enum: ["claude", "codex"] },
};
const object = (properties: object, required: string[] = []) => ({
  type: "object", properties, required, additionalProperties: false,
});

const memoryFields = { kind: { enum: [...memoryKinds] }, title: label(200), content: label(20_000), sensitivity: { enum: [...sensitivities] } };
const projectFields = { name: label(80), description: { type: "string", maxLength: 2_000 } };
const statusBody = object({ status: { enum: ["active", "archived"] } }, ["status"]);
const clock = { type: "string", pattern: "^\\d{2}:\\d{2}$" };
const scheduleFields = {
  request: label(8_000), agentId: { anyOf: [label(64), { type: "null" }] }, priority: { enum: [1, 2, 3] }, review: { type: "boolean" },
  scenario: { enum: [...demoScenarios, null] }, zone: label(64), catchUp: { type: "boolean" },
  rule: {
    oneOf: [
      object({ type: { const: "once" }, date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }, time: clock }, ["type", "date", "time"]),
      object({ type: { const: "weekly" }, days: { type: "array", minItems: 1, maxItems: 7, items: { type: "integer", minimum: 1, maximum: 7 } }, time: clock }, ["type", "days", "time"]),
      object({ type: { const: "monthly" }, day: { type: "integer", minimum: 1, maximum: 31 }, time: clock }, ["type", "day", "time"]),
    ],
  },
};

interface InProject {
  projectId: string;
}
interface ProjectItem extends InProject {
  id: string;
}

// Kullanıcı, bağladığı hizmetin sayfasından bu adrese döner. Başka siteden gelindiği için panel çerezi taşınmaz, isteği tek kullanımlık state değeri tanıtır.
const returnPath = "/baglanti/donus";
const openRoutes = new Set(["/", "/*", loginPath, returnPath, "/api/health"]);
const safeMethods = new Set(["GET", "HEAD"]);
const contentPolicy = "default-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";
const beatMs = 15_000;

export function createServer({ workspace, sessions, port, webRoot, extraOrigins = [] }: ServerOptions) {
  const { mode, office, engine, projects, memory, files, views, runs, backups, guard, approvals, changes, notifications, scheduler, outbound, connections } = workspace;
  const app = Fastify({ ajv: { customOptions: { removeAdditional: false, coerceTypes: false } }, bodyLimit: 128 * 1024 });
  const address = `${host}:${port ?? portFor(mode)}`;
  const origins = new Set([`http://${address}`, ...extraOrigins]);

  app.removeContentTypeParser("text/plain");

  // Başka bir sitenin veya yönlendirilmiş bir alan adının yerel servise erişmesini engeller.
  app.addHook("onRequest", async (request) => {
    if (request.headers.host !== address) throw new OfficeError(403, "İzin verilmeyen adres.");
    const origin = request.headers.origin;
    if (origin !== undefined && !origins.has(origin)) throw new OfficeError(403, "İzin verilmeyen kaynak.");

    // Oturum istemeyen yollar tek tek sayılır. Eşleşen yolun kendisine bakıldığı için kodlanmış adresle aşılamaz.
    const route = request.routeOptions.url;
    // 127.0.0.1 üzerindeki başka bir sayfa aynı site sayılır ve çerezi taşıyabilir. Tarayıcının bildirdiği kaynak da panelin kendisi olmalıdır.
    const site = request.headers["sec-fetch-site"];
    if (route?.startsWith("/api/") && site !== undefined && site !== "same-origin" && site !== "none") throw new OfficeError(403, "İzin verilmeyen kaynak.");
    if (route === undefined || openRoutes.has(route)) return;
    const csrf = sessions.csrfOf(request.headers.cookie);
    if (!csrf) throw new OfficeError(401, "Oturum açık değil. Terminaldeki giriş bağlantısını kullanın.");
    if (!safeMethods.has(request.method) && !sessions.matches(csrf, request.headers["x-csrf-token"])) {
      throw new OfficeError(403, "İstek doğrulanamadı. Sayfayı yenileyin.");
    }
  });

  app.addHook("onSend", async (request, reply) => {
    const policy = request.routeOptions.url === "/api/preview-shell"
      ? "sandbox allow-same-origin; default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'"
      : contentPolicy;
    reply.header("X-Content-Type-Options", "nosniff").header("Referrer-Policy", "no-referrer").header("Cross-Origin-Resource-Policy", "same-origin").header("Content-Security-Policy", policy);
  });

  // Boş belgeye yalnızca panel, izinli görsel öğeleri ekler. Model kodu çalıştırılmaz.
  app.get("/api/preview-shell", async (_request, reply) =>
    reply.header("Cache-Control", "no-store").type("text/html").send('<!doctype html><html lang="tr"><head><title>Arayüz önizlemesi</title></head><body></body></html>'));

  // Değişiklik yapan her istekten sonra açık paneller güncel veriyi yeniden okur.
  app.addHook("onResponse", async (request, reply) => {
    if (!safeMethods.has(request.method) && reply.statusCode < 500) changes.touch();
  });

  // Bozuk kodlanmış metin sessizce kaydedilirse geri kazanılamaz.
  app.addHook("preValidation", async (request) => {
    if (request.body && JSON.stringify(request.body).includes("\uFFFD")) throw new OfficeError(400, "Metin UTF-8 olarak gönderilmedi.");
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof OfficeError) return reply.code(error.statusCode).send({ error: error.message });
    const status = (error as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) return reply.code(status).send({ error: "İstek geçersiz." });
    console.error("Beklenmeyen sunucu hatası:", error instanceof Error ? error.message : "bilinmiyor");
    return reply.code(500).send({ error: "İşlem tamamlanamadı." });
  });

  app.get("/api/health", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
    return { status: "ok", mode };
  });

  app.get<{ Querystring: { anahtar?: string } }>(loginPath, async (request, reply) => {
    const cookie = sessions.open(String(request.query.anahtar ?? ""));
    if (cookie) reply.header("Set-Cookie", cookie);
    return reply.header("Cache-Control", "no-store").redirect("/", 303);
  });

  app.get("/api/session", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    return { mode, csrf: sessions.csrfOf(request.headers.cookie), limits: { ...defaultLimits, maxRuns, maxTextBytes }, permissions };
  });

  // Akış yalnızca sıra numarası taşır. Panel her bağlantıda ve her değişiklikte veriyi kendi proje yolundan yeniden okur.
  const streams = new Set<() => void>();
  app.get("/api/events", async (_request, reply) => {
    reply.hijack();
    const { raw } = reply;
    raw.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    const send = (revision: number) => raw.write(`event: degisiklik\ndata: ${revision}\n\n`);
    const unsubscribe = changes.subscribe(send);
    const beat = setInterval(() => raw.write("event: nabiz\ndata: 0\n\n"), beatMs);
    const end = () => {
      clearInterval(beat);
      unsubscribe();
      streams.delete(end);
      raw.end();
    };
    streams.add(end);
    raw.on("close", end);
    send(changes.revision());
  });
  app.addHook("preClose", async () => streams.forEach((end) => end()));

  app.get("/api/activity", async () => views.listActivity());
  app.get("/api/deliveries", async () => views.listDeliveries());

  app.get("/api/notifications", async () => notifications.list());
  const position = { type: "integer", minimum: 1 };
  app.post<{ Body: { id: number } | { through: number } }>(
    "/api/notifications/read",
    { schema: { body: { oneOf: [object({ id: position }, ["id"]), object({ through: position }, ["through"])] } } },
    async (request) => {
      notifications.markRead(request.body);
      return notifications.list();
    },
  );

  // Adres yalnızca kaydedilirken alınır ve hiçbir yanıtta geri verilmez.
  app.get("/api/channels", async () => outbound.channels());
  app.post<{ Body: { kind: ChannelKind; name: string } & TargetInput }>(
    "/api/channels",
    { schema: { body: object({ kind: { enum: [...channelKinds] }, name: label(60), address: label(500), recipient: label(40) }, ["kind", "name", "address"]) } },
    async (request, reply) => reply.code(201).send(await outbound.addChannel(request.body)),
  );
  app.delete<{ Params: { id: string } }>("/api/channels/:id", async (request) => {
    outbound.removeChannel(request.params.id);
    return outbound.channels();
  });

  const decision = { schema: { body: object({ digest: label(64) }, ["digest"]) } };
  app.get("/api/approvals", async () => approvals.list());
  app.post<{ Params: { id: string }; Body: { digest: string } }>("/api/approvals/:id/approve", decision, async (request) =>
    approvals.approve(request.params.id, request.body.digest));
  app.post<{ Params: { id: string }; Body: { digest: string } }>("/api/approvals/:id/reject", decision, async (request) =>
    approvals.reject(request.params.id, request.body.digest));

  app.get("/api/departments", async () => office.listDepartments());
  app.post<{ Body: { name: string } }>(
    "/api/departments",
    { schema: { body: object({ name: label(80) }, ["name"]) } },
    async (request, reply) => reply.code(201).send(office.createDepartment(request.body.name)),
  );
  app.patch<{ Params: { id: string }; Body: { name?: string; status?: Department["status"] } }>(
    "/api/departments/:id",
    { schema: { body: { ...object({ name: label(80), status: { enum: ["active", "archived"] } }), minProperties: 1 } } },
    async (request) => office.updateDepartment(request.params.id, request.body),
  );

  app.get("/api/agents", async () => office.listAgents());
  app.put<{ Body: Pick<AgentFields, "provider" | "inference"> & { onlyCurrent?: boolean } }>("/api/agents/provider", {
    schema: { body: object({ provider: agentFields.provider, inference, onlyCurrent: { type: "boolean" } }, ["provider"]) },
  }, async (request) => office.changeProviders(request.body.provider, request.body.inference, request.body.onlyCurrent));
  app.put("/api/agents/provider/recommended", async () => office.applyRecommended());
  app.get<{ Params: { id: string } }>("/api/agents/:id", async (request) => ({
    ...office.getAgent(request.params.id),
    versions: office.listVersions(request.params.id),
  }));
  app.post<{ Body: AgentFields }>(
    "/api/agents",
    { schema: { body: object({ ...agentFields, inference }, Object.keys(agentFields)) } },
    async (request, reply) => {
      const agent = office.createAgent(request.body);
      connections.welcome(agent.id);
      return reply.code(201).send(agent);
    },
  );
  app.patch<{ Params: { id: string }; Body: { expectedVersion: number; changes: AgentChanges } }>(
    "/api/agents/:id",
    {
      schema: {
        body: object(
          {
            expectedVersion: { type: "integer", minimum: 1 },
            changes: {
              ...object({ ...agentFields, inference, permissions: { type: "array", uniqueItems: true, items: { enum: [...permissions] } } }),
              minProperties: 1,
            },
          },
          ["expectedVersion", "changes"],
        ),
      },
    },
    async (request) => office.updateAgent(request.params.id, request.body.expectedVersion, request.body.changes),
  );
  // Modele giden talimatın bölümleri, motorun kullandığı işlevden okunur.
  app.get<{ Params: { id: string } }>("/api/agents/:id/prompt", async (request) => {
    const agent = office.getAgent(request.params.id);
    const offers = connections.offers(agent.id);
    const uses: { use: PromptUse; title: string }[] = agent.id === plannerId
      ? [{ use: "plan", title: "Görev planlarken" }, { use: "gorev", title: "Görüşmede ve toplantı özetinde" }]
      : [{ use: "gorev", title: "Görevde ve görüşmede" }, { use: "kontrol", title: "Başka ajanın işini kontrol ederken" }];
    return {
      standard: standardOf(agent),
      uses: uses.map(({ use, title }) => ({
        use, title, parts: promptParts({ agent, use, localTool: agent.permissions.includes("test"), tools: offers, team: office.listAgents(), connected: connections.offers }),
      })),
    };
  });
  app.get("/api/specialists", async () => specialists.map(({ summary: _summary, ...item }) => item));

  // MCP bağlantıları. Erişim anahtarı yalnızca kaydedilirken alınır ve hiçbir yanıtta geri verilmez.
  app.get("/api/mcp", async () => connections.overview());
  app.post<{ Params: { id: string }; Body: { token?: string } | undefined }>(
    "/api/mcp/presets/:id",
    { schema: { body: { anyOf: [object({ token: label(2_000) }), { type: "null" }] } } },
    async (request, reply) => reply.code(201).send(await connections.addPreset(request.params.id, request.body?.token)),
  );
  app.post<{ Body: { preset: string } | { connection: string } | { name: string; url: string } }>(
    "/api/mcp/login",
    { schema: { body: { oneOf: [object({ preset: label(64) }, ["preset"]), object({ connection: label(64) }, ["connection"]), object({ name: label(60), url: label(500), free: { const: true } }, ["name", "url", "free"])] } } },
    async (request) => connections.login(request.body, `http://${address}${returnPath}`),
  );
  app.get<{ Querystring: { code?: unknown; state?: unknown; iss?: unknown; error?: unknown } }>(returnPath, async (request, reply) => {
    const text = (value: unknown) => (typeof value === "string" && value.length <= 8_000 ? value : undefined);
    const { code, state, iss, error } = request.query;
    let message: string;
    let status = 200;
    try {
      message = `${await connections.completeLogin({ code: text(code), state: text(state), iss: text(iss), error: text(error) })} bağlandı. Bu sekmeyi kapatıp AI Office’e dönebilirsin.`;
      changes.touch();
    } catch (problem) {
      if (!(problem instanceof OfficeError)) console.error("Hesapla giriş tamamlanamadı:", problem instanceof Error ? problem.message : "bilinmiyor");
      status = problem instanceof OfficeError ? problem.statusCode : 500;
      message = problem instanceof OfficeError ? problem.message : "Giriş tamamlanamadı.";
    }
    const safe = message.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);
    return reply.code(status).header("Cache-Control", "no-store").type("text/html; charset=utf-8")
      .send(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>AI Office bağlantısı</title></head><body><main><h1>${status === 200 ? "Bağlantı kuruldu" : "Bağlantı kurulamadı"}</h1><p>${safe}</p></main></body></html>`);
  });
  app.post<{ Body: { name: string; url: string; token?: string } }>(
    "/api/mcp",
    { schema: { body: object({ name: label(60), url: label(500), token: label(2_000), free: { const: true } }, ["name", "url", "free"]) } },
    async (request, reply) => reply.code(201).send(await connections.add(request.body)),
  );
  app.post<{ Params: { id: string } }>("/api/mcp/:id/refresh", async (request) => connections.refresh(request.params.id));
  app.delete<{ Params: { id: string } }>("/api/mcp/:id", async (request) => {
    connections.remove(request.params.id);
    return connections.overview();
  });
  app.put<{ Params: { id: string }; Body: { tools: AgentTool[] } }>(
    "/api/agents/:id/tools",
    {
      schema: {
        body: object({
          tools: { type: "array", maxItems: maxAgentTools, items: object({ connectionId: label(64), tool: label(100), mode: { enum: ["sor", "otomatik"] } }, ["connectionId", "tool", "mode"]) },
        }, ["tools"]),
      },
    },
    async (request) => connections.setAgentTools(request.params.id, request.body.tools),
  );

  // Yetki genişletme doğrudan uygulanmaz, onay merkezine istek açar.
  app.post<{ Params: { id: string }; Body: { expectedVersion: number; permissions: Permission[] } }>(
    "/api/agents/:id/permission-request",
    {
      schema: {
        body: object(
          { expectedVersion: { type: "integer", minimum: 1 }, permissions: { type: "array", uniqueItems: true, items: { enum: [...permissions] } } },
          ["expectedVersion", "permissions"],
        ),
      },
    },
    async (request, reply) => reply.code(201).send(approvals.request("yetki_genislet", { agentId: request.params.id, ...request.body })),
  );
  app.put<{ Params: { id: string }; Body: { status: AgentStatus } }>(
    "/api/agents/:id/status",
    { schema: { body: object({ status: { enum: ["active", "disabled", "archived"] } }, ["status"]) } },
    async (request) => office.setAgentStatus(request.params.id, request.body.status),
  );

  // Hesap özeti dışarı verilmez.
  const show = ({ account: _account, ...connection }: Connection) => connection;
  const providerParams = object({ provider: { enum: ["claude", "codex"] } }, ["provider"]);
  const requireReal = () => {
    if (mode === "demo") throw new OfficeError(409, "Demo modunda hesap teyidi kullanılmaz.");
  };

  // Hesap ve kota okunur, model isteği gönderilmez.
  app.get("/api/providers", async () => (await Promise.all([guard.read("claude"), guard.read("codex")])).map(show));
  app.get("/api/usage", async () => guard.summary());
  app.post<{ Params: { provider: Provider } }>("/api/providers/:provider/recheck", { schema: { params: providerParams } }, async (request) => {
    requireReal();
    return show(await guard.recheck(request.params.provider));
  });
  app.post<{ Params: { provider: Provider }; Body: { plan: string; paidUsageOff: true; runs?: number } }>(
    "/api/providers/:provider/confirmation",
    {
      schema: {
        params: providerParams,
        body: object({ plan: label(40), paidUsageOff: { const: true }, runs: { type: "integer", minimum: 1, maximum: maxRuns } }, ["plan", "paidUsageOff"]),
      },
    },
    async (request) => {
      requireReal();
      return show(await guard.confirm(request.params.provider, request.body));
    },
  );
  app.delete<{ Params: { provider: Provider } }>("/api/providers/:provider/confirmation", { schema: { params: providerParams } }, async (request) => {
    guard.revoke(request.params.provider, "Kullanıcı teyidi geri aldı.");
    return guard.summary();
  });

  app.get("/api/projects", async () => projects.list());
  app.post<{ Body: { name: string; description?: string } }>(
    "/api/projects",
    { schema: { body: object(projectFields, ["name"]) } },
    async (request, reply) => reply.code(201).send(projects.create(request.body)),
  );

  // Proje verisine giden her yol proje kimliği taşır. Başka projenin kaydı 404 döner.
  app.register(async (scope) => {
    scope.addHook<{ Params: InProject }>("preHandler", async (request) => {
      projects.get(request.params.projectId);
    });

    scope.get<{ Params: InProject }>("/", async (request) => projects.get(request.params.projectId));
    scope.patch<{ Params: InProject; Body: ProjectChanges }>(
      "/",
      {
        schema: {
          body: {
            ...object({ ...projectFields, status: { enum: ["active", "archived"] }, providerSharing: { type: "boolean" } }), minProperties: 1,
          },
        },
      },
      async (request) => projects.update(request.params.projectId, request.body),
    );

    scope.get<{ Params: InProject; Querystring: { q: string } }>(
      "/search",
      { schema: { querystring: object({ q: label(200) }, ["q"]) } },
      async (request) => workspace.search(request.params.projectId, request.query.q),
    );
    scope.get<{ Params: ProjectItem }>("/runs/:id", async (request) => runs.getRun(request.params.projectId, request.params.id));
    scope.get<{ Params: ProjectItem }>("/agents/:id/runs", async (request) => runs.listRuns(request.params.projectId, request.params.id));

    registerRooms(scope,workspace);
    registerStudio(scope,workspace);
    registerResearch(scope,workspace);
    scope.get<{Params:InProject}>("/insights",async({params:p})=>{
      const stats=(sql:string)=>workspace.db.prepare(sql).all(p.projectId);
      return {
        performance:stats(`SELECT s.agent_id agent,v.department_id department,s.status,count(*) total FROM steps s
         JOIN tasks t ON t.id=s.task_id JOIN agent_versions v ON v.agent_id=s.agent_id AND v.version=s.agent_version
         WHERE t.project_id=? AND t.kind='task' GROUP BY s.agent_id,v.department_id,s.status`),
        usage:stats(`SELECT r.provider,count(*) calls, sum(r.input_tokens+r.output_tokens) tokens,
          count(r.input_tokens+r.output_tokens) known,sum(r.duration_ms) ms
          FROM runs r JOIN steps s ON s.id=r.step_id JOIN tasks t ON t.id=s.task_id
          WHERE t.project_id=? GROUP BY r.provider`),
        rounds:stats(`SELECT count(*) total FROM discussion_rounds d JOIN tasks t ON t.id=d.task_id WHERE t.project_id=? AND t.status='completed'`)[0]!.total,
        versions:stats("SELECT count(*) total FROM studio WHERE project_id=?")[0]!.total,
      };
    });
    scope.get<{ Params: ProjectItem }>("/agents/:id/growth", async ({params:p}) =>
      growth(workspace.db, office, p.projectId, p.id));
    scope.put<{ Params: ProjectItem; Body: Profile }>("/agents/:id/growth", {
      schema:{body:object({ mentor:{type:"string",maxLength:64}, style:{enum:styles}, version:{type:"integer",minimum:0} },["mentor","style","version"])}
    }, async ({params:p,body}) => { projects.requireActive(p.projectId); return saveProfile(workspace.db, office, p.projectId, p.id, body); });

    // Görüşme iletisi, seçilen ajana verilen küçük bir görevdir ve aynı kota kurallarına uyar.
    scope.get<{ Params: ProjectItem }>("/agents/:id/messages", async (request) => {
      office.getAgent(request.params.id);
      return views.listMessages(request.params.projectId, request.params.id);
    });
    scope.post<{ Params: ProjectItem; Body: { text: string; requestKey?: string } }>(
      "/agents/:id/messages",
      { schema: { body: object({ text: label(4_000), requestKey: label(100) }, ["text"]) } },
      async (request, reply) => {
        const { projectId, id } = request.params;
        const { text, requestKey } = request.body;
        const taskId = engine.createTask({ projectId, agentId: id, request: text, requestKey, kind: "chat" });
        return reply.code(202).send(views.listMessages(projectId, id).find((item) => item.taskId === taskId));
      },
    );

    scope.get<{ Params: InProject }>("/tasks", async (request) => views.listTasks(request.params.projectId));
    scope.get<{ Params: ProjectItem }>("/tasks/:id", async (request) => views.getTask(request.params.projectId, request.params.id));
    scope.get<{ Params: ProjectItem & { stepId: string } }>("/tasks/:id/draft/:stepId", async (request, reply) => {
      const { projectId, id, stepId } = request.params;
      reply.header("Cache-Control", "no-store");
      return engine.liveDraft(projectId, id, stepId);
    });
    scope.post<{ Params: ProjectItem; Body: Revision }>("/tasks/:id/revise", {
      bodyLimit: 4_100_000,
      schema: { body: object({ mode: { enum: ["live", "copy"] }, stepId: label(64), runId: label(64), note: label(4000), edited: label(900_000), requestKey: label(64) },
        ["mode", "stepId", "runId", "note", "requestKey"]) },
    }, async (request, reply) => {
      const { projectId, id } = request.params;
      return reply.code(202).send({ id: engine.revise(projectId, id, request.body) });
    });
    scope.post<{ Params: InProject; Body: Omit<NewTask, "projectId"> }>(
      "/tasks",
      {
        schema: {
          body: object(
            {
              request: label(8_000), agentId: label(64), priority: { enum: [1, 2, 3] }, review: { type: "boolean" },
              writes: { type: "array", maxItems: 20, uniqueItems: true, items: label(400) }, requestKey: label(100),
              scenario: { enum: [...demoScenarios] },
            },
            ["request"],
          ),
        },
      },
      async (request, reply) => {
        // Gerçek modda görev kaydedilir, ancak hesap teyidi olmadan sağlayıcıya istek gitmez.
        if (mode !== "demo" && request.body.scenario) throw new OfficeError(400, "Demo senaryosu gerçek modda kullanılamaz.");
        const { projectId } = request.params;
        return reply.code(202).send(views.getTask(projectId, engine.createTask({ ...request.body, projectId })));
      },
    );
    const taskAction = (action: (id: string) => void) => async (request: { params: ProjectItem }) => {
      const { projectId, id } = request.params;
      views.getTask(projectId, id);
      action(id);
      return views.getTask(projectId, id);
    };
    scope.post<{ Params: ProjectItem }>("/tasks/:id/cancel", taskAction(engine.cancelTask));
    scope.post<{ Params: ProjectItem; Body: { quotaChecked?: boolean } | null | undefined }>("/tasks/:id/resume", async (request) => {
      const quotaChecked = request.body?.quotaChecked === true;
      return taskAction((id) => engine.resumeTask(id, { quotaChecked }))(request);
    });
    scope.post<{ Params: ProjectItem; Body: { answer: string } }>(
      "/tasks/:id/answer",
      { schema: { body: object({ answer: label(4_000) }, ["answer"]) } },
      async (request) => taskAction((id) => engine.answerTask(id, request.body.answer))(request),
    );

    // Dış gönderim doğrudan yapılmaz, gönderilecek metni gösteren bir onay isteği açar.
    scope.post<{ Params: ProjectItem; Body: Pick<SendRequest, "channelId" | "text"> }>(
      "/tasks/:id/send-request",
      { schema: { body: object({ channelId: label(64), text: label(maxTextBytes) }, ["channelId", "text"]) } },
      async (request, reply) => {
        const { projectId, id } = request.params;
        return reply.code(201).send(approvals.request("dis_gonder", { ...request.body, projectId, taskId: id }));
      },
    );
    scope.get<{ Params: InProject }>("/sends", async (request) => outbound.sends(request.params.projectId));
    scope.put<{ Params: ProjectItem; Body: { arrived: boolean } }>(
      "/sends/:id/result",
      { schema: { body: object({ arrived: { type: "boolean" } }, ["arrived"]) } },
      async (request) => {
        outbound.settle(request.params.projectId, request.params.id, request.body.arrived);
        return outbound.sends(request.params.projectId);
      },
    );

    const requireDemoScenario = (scenario: unknown) => {
      if (mode !== "demo" && scenario) throw new OfficeError(400, "Demo senaryosu gerçek modda kullanılamaz.");
    };
    scope.get<{ Params: InProject }>("/schedules", async (request) => scheduler.list(request.params.projectId));
    scope.post<{ Params: InProject; Body: ScheduleFields & { rule: Rule } }>(
      "/schedules",
      { schema: { body: object(scheduleFields, Object.keys(scheduleFields)) } },
      async (request, reply) => {
        requireDemoScenario(request.body.scenario);
        return reply.code(201).send(scheduler.create(request.params.projectId, request.body));
      },
    );
    scope.patch<{ Params: ProjectItem; Body: Partial<ScheduleFields> }>(
      "/schedules/:id",
      { schema: { body: { ...object(scheduleFields), minProperties: 1 } } },
      async (request) => {
        requireDemoScenario(request.body.scenario);
        return scheduler.update(request.params.projectId, request.params.id, request.body);
      },
    );
    scope.put<{ Params: ProjectItem; Body: { status: ScheduleStatus } }>(
      "/schedules/:id/status",
      { schema: { body: object({ status: { enum: ["active", "paused", "archived"] } }, ["status"]) } },
      async (request) => scheduler.setStatus(request.params.projectId, request.params.id, request.body.status),
    );

    scope.post<{ Params: InProject }>("/delete-request", async (request, reply) =>
      reply.code(201).send(approvals.request("kayit_sil", { projectId: request.params.projectId })));
    scope.post<{ Params: ProjectItem }>("/tasks/:id/delete-request", async (request, reply) =>
      reply.code(201).send(approvals.request("kayit_sil", { projectId: request.params.projectId, taskId: request.params.id })));
    scope.get<{ Params: InProject }>("/delivery.zip", async (request, reply) => {
      const project = projects.get(request.params.projectId);
      return reply.type("application/zip").header("Content-Disposition", "attachment; filename=teslim.zip")
        .send(projectZip(files, workspace.db, project.id));
    });
    scope.get<{ Params: InProject }>("/files", async (request) => files.list(request.params.projectId));
    scope.post<{ Params: InProject; Body: { name: string; content: string } }>(
      "/files",
      // Türkçe karakterler ve JSON kaçışları için karakter sınırından daha geniş gövde.
      { bodyLimit: 4 * 1024 * 1024, schema: { body: object({ name: label(120), content: { type: "string", maxLength: maxFileCharacters } }, ["name", "content"]) } },
      async (request, reply) => {
        const { projectId } = request.params;
        projects.requireActive(projectId);
        return reply.code(201).send(files.add({ ...request.body, projectId, kind: "belge" }));
      },
    );
    scope.get<{ Params: ProjectItem }>("/files/:id", async (request, reply) => {
      const { file, content } = files.read(request.params.projectId, request.params.id);
      const type = binaryType(content);
      const mime = type === null ? "text/plain; charset=utf-8" : type === "glb" ? "model/gltf-binary" : type === "blend" ? "application/octet-stream" : `image/${type === "jpg" ? "jpeg" : type}`;
      return reply
        .header("Content-Type", mime)
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`)
        .send(content);
    });
    scope.put<{ Params: ProjectItem; Body: { status: "active" | "archived" } }>(
      "/files/:id/status",
      { schema: { body: statusBody } },
      async (request) => {
        projects.requireActive(request.params.projectId);
        return files.setStatus(request.params.projectId, request.params.id, request.body.status);
      },
    );
    scope.post<{ Params: ProjectItem }>("/files/:id/delete-request", async (request, reply) =>
      reply.code(201).send(approvals.request("dosya_sil", { projectId: request.params.projectId, fileId: request.params.id })));
    scope.post<{ Params: ProjectItem }>("/memory/:id/promote", async (request, reply) =>
      reply.code(201).send(memory.promote(request.params.projectId, request.params.id)));
  }, { prefix: "/api/projects/:projectId" });

  // Şirket hafızası projesiz, proje hafızası proje yolunun altındadır. İkisi aynı işlemleri sunar.
  for (const base of ["/api/memory", "/api/projects/:projectId/memory"]) {
    const projectOf = (params: unknown) => {
      const id = (params as Partial<InProject>).projectId;
      return id === undefined ? null : projects.get(id).id;
    };
    app.get(base, async (request) => memory.list(projectOf(request.params)));
    app.post<{ Body: NewMemory }>(
      base,
      { schema: { body: object({ ...memoryFields, agentId: label(64), sourceTaskId: label(64) }, ["kind", "title", "content"]) } },
      async (request, reply) => reply.code(201).send(memory.create(projectOf(request.params), request.body)),
    );
    app.get<{ Params: { id: string } }>(`${base}/:id`, async (request) => {
      const projectId = projectOf(request.params);
      return { ...memory.get(projectId, request.params.id), versions: memory.versions(projectId, request.params.id) };
    });
    app.patch<{ Params: { id: string }; Body: { expectedVersion: number; changes: Partial<MemoryFields> } }>(
      `${base}/:id`,
      {
        schema: {
          body: object(
            { expectedVersion: { type: "integer", minimum: 1 }, changes: { ...object(memoryFields), minProperties: 1 } },
            ["expectedVersion", "changes"],
          ),
        },
      },
      async (request) => memory.update(projectOf(request.params), request.params.id, request.body.expectedVersion, request.body.changes),
    );
    app.put<{ Params: { id: string }; Body: { status: MemoryEntry["status"] } }>(
      `${base}/:id/status`,
      { schema: { body: statusBody } },
      async (request) => memory.setStatus(projectOf(request.params), request.params.id, request.body.status),
    );
  }

  app.get("/api/backups", async () => backups.list());
  app.post("/api/backups", async (_request, reply) => reply.code(201).send(backups.create()));
  app.post<{ Params: { id: string } }>("/api/backups/:id/restore", async (request, reply) =>
    reply.code(201).send(backups.prepareRestore(request.params.id)));
  app.post<{ Params: { id: string } }>("/api/backups/:id/delete-request", async (request, reply) =>
    reply.code(201).send(approvals.request("yedek_sil", { backupId: request.params.id })));
  app.get("/api/storage", async () => backups.locations());
  app.put<{ Body: { id: string } }>(
    "/api/storage",
    { schema: { body: object({ id: label(64) }, ["id"]) } },
    async (request) => backups.activate(request.body.id),
  );

  app.get("/api/queue", async () => engine.queueState());
  app.post("/api/queue/stop", async () => {
    workspace.stopAll();
    return engine.queueState();
  });
  app.post("/api/queue/start", async () => {
    engine.clearStop();
    return engine.queueState();
  });

  if (webRoot) app.register(fastifyStatic, { root: webRoot });
  return app;
}
