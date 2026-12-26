import { useState } from "react";
import type { Agent } from "../../server/office/agents.ts";
import type { AgentTool, AuthKind, CallView, ConnectionView, PresetView, ToolMode } from "../../server/mcp/connections.ts";
import type { StoredFile } from "../../server/projects/files.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { formatTime } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { Button, Check, Dialog, Field, Form, Loading, Problem } from "../ui.tsx";

export interface McpOverview {
  presets: PresetView[];
  connections: ConnectionView[];
  agents: Record<string, AgentTool[]>;
}

export const useConnections = () => useData<McpOverview>("/api/mcp");

interface LoginPage { name: string; address: string; host: string }
type StartLogin = (name: string, target: { preset: string } | { connection: string } | { name: string; url: string; free: true }) => Promise<void>;

const entries: Record<AuthKind, string> = { yok: "Anahtarsız", anahtar: "Erişim anahtarıyla", oturum: "Hesabımla, tarayıcıda giriş yaparak" };
const authLabels: Record<AuthKind, string> = { yok: "", anahtar: " · anahtarlı", oturum: " · hesabınla bağlı" };

function KeyField({ value, onChange, hint, required }: { value: string; onChange(value: string): void; hint?: string | null; required?: boolean }) {
  return (
    <Field label="Erişim anahtarı" hint={`${hint ? `${hint} ` : ""}Windows hesabına bağlı olarak şifrelenir ve yeniden gösterilmez.`}>
      {(props) => <input {...props} type="password" required={required} maxLength={2_000} autoComplete="off" value={value} onChange={(event) => onChange(event.target.value)} />}
    </Field>
  );
}

function AddServer({ done, login }: { done(): void; login: StartLogin }) {
  const [fields, setFields] = useState({ name: "", url: "", token: "" });
  const [auth, setAuth] = useState<AuthKind>("yok");
  const [free, setFree] = useState(false);
  const action = useAction();
  const set = (change: Partial<typeof fields>) => setFields((old) => ({ ...old, ...change }));
  const save = () => void action.run(async () => {
    const { token, ...rest } = fields;
    if (auth === "oturum") await login(rest.name, { ...rest, free: true });
    else await api("POST", "/api/mcp", { ...rest, free, ...(auth === "anahtar" && { token }) });
    done();
  }, auth === "oturum" ? undefined : "Bağlantı eklendi.");
  return (
    <Form onSubmit={save}>
      <Field label="Bağlantı adı">{(props) => <input {...props} required maxLength={60} value={fields.name} onChange={(event) => set({ name: event.target.value })} />}</Field>
      <Field label="Sunucu adresi" hint="https:// ile başlayan uzak sunucu veya bu bilgisayardaki http://127.0.0.1 adresi. Program başlatan (stdio) sunucular desteklenmez.">
        {(props) => <input {...props} required maxLength={500} autoComplete="off" spellCheck={false} placeholder="https://ornek.com/mcp" value={fields.url} onChange={(event) => set({ url: event.target.value })} />}
      </Field>
      <Field label="Giriş türü">
        {(props) => (
          <select {...props} value={auth} onChange={(event) => setAuth(event.target.value as AuthKind)}>
            {Object.entries(entries).map(([kind, text]) => <option key={kind} value={kind}>{text}</option>)}
          </select>
        )}
      </Field>
      {auth === "anahtar" && <KeyField required value={fields.token} onChange={(token) => set({ token })} />}
      <Check checked={free} onChange={setFree}>Bu sunucunun ücretsiz olduğunu ve hesabımda ücretli kullanım açık olmadığını kontrol ettim</Check>
      <Problem text={action.error} />
      <Button type="submit" tone="primary" disabled={action.busy || !free}>{action.busy ? "Sunucu okunuyor…" : auth === "oturum" ? "Giriş sayfasını hazırla" : "Sunucuyu bağla"}</Button>
    </Form>
  );
}

function PresetRow({ item, demo, login }: { item: PresetView; demo: boolean; login: StartLogin }) {
  const [asking, ask] = useState(false);
  const [token, setToken] = useState("");
  const action = useAction();
  const path = `/api/mcp/presets/${item.id}`;
  const plain = demo || item.kind === "acik" || item.kind === "yerel";
  return (
    <li>
      <div>
        <p><strong>{item.name}</strong></p>
        <p className="hint">{item.text}</p>
        {item.agents.length > 0 && <p className="hint">Bağlanınca kullanacak ajanlar: {item.agents.join(", ")}</p>}
        {item.closed && <p>{item.closed}</p>}
        <Problem text={action.error} />
        {asking && (
          <Form onSubmit={() => void action.run(() => api("POST", path, { token }), `${item.name} bağlandı.`)}>
            <KeyField required hint={item.keyHint} value={token} onChange={setToken} />
            <Button type="submit" tone="primary" disabled={action.busy}>Anahtarla bağla</Button>
          </Form>
        )}
      </div>
      {item.closed ? <span className="access" data-access="Kapalı">Kapalı</span>
        : plain ? <Button disabled={action.busy} aria-label={`Bağla: ${item.name}`} onClick={() => void action.run(() => api("POST", path), `${item.name} bağlandı.`)}>Bağla</Button>
        : item.kind === "hesap" ? <Button disabled={action.busy} aria-label={`Hesabımla bağla: ${item.name}`} onClick={() => void action.run(() => login(item.name, { preset: item.id }))}>Hesabımla bağla</Button>
        : !asking && <Button aria-label={`Anahtar gir: ${item.name}`} onClick={() => ask(true)}>Anahtar gir</Button>}
    </li>
  );
}

// Bağlantılar ofis genelindedir. Hangi ajanın hangi aracı kullanacağı ajanın kendi sayfasında seçilir.
export function McpDialog({ onClose }: { onClose(): void }) {
  const { session, agentName } = useOffice();
  const source = useConnections();
  const action = useAction();
  const [adding, setAdding] = useState(false);
  const [page, setPage] = useState<LoginPage | null>(null);
  const login: StartLogin = async (name, target) => setPage({ name, ...await api<Omit<LoginPage, "name">>("POST", "/api/mcp/login", target) });
  // Giriş başka sekmede biter. Bağlantı listeye düşünce yönlendirme kapanır.
  const waiting = page && !source.data?.connections.some((item) => item.name === page.name && !item.needsLogin) ? page : null;
  return (
    <Dialog title="MCP bağlantıları" onClose={onClose}>
      <p>Aracı AI Office çağırır, Claude Code ve Codex araçsız kalır. Yalnızca ücretsiz sunucular bağlanır. Hazır bir araç bağlanınca ona uygun ajanlara verilir, ajanın sayfasından değiştirirsin.</p>
      {session.mode === "demo" && <p className="hint">Demo ağa çıkmaz, araçlar örnek sonuç üretir.</p>}
      <Problem text={action.error} />
      {waiting && (
        <div className="login" role="status">
          <p><strong>{waiting.name}</strong> için giriş sayfası hazır. Parolanı yalnızca hizmetin kendi sayfasında yaz. İzin sayfasında uygulama “Local MCP client” adıyla görünür. İzin verince bağlantı burada görünür. Sayfa 10 dakika geçerlidir.</p>
          <p className="actions"><a className="button" href={waiting.address} target="_blank" rel="noopener noreferrer">{waiting.host} giriş sayfasını aç</a><Button onClick={() => setPage(null)}>Vazgeç</Button></p>
        </div>
      )}
      <Loading source={source}>
        {({ presets, connections, agents }) => (
          <>
            <h3>Bağlı sunucular</h3>
            {connections.length === 0 && <p className="hint">Bağlı sunucu yok.</p>}
            <ul className="rows">
              {connections.map((item) => {
                const users = Object.keys(agents).filter((id) => agents[id]!.some((tool) => tool.connectionId === item.id));
                return (
                  <li key={item.id}>
                    <div>
                      <p><strong>{item.name}</strong></p>
                      <p className="hint">{item.host} · {item.tools.length} araç{authLabels[item.auth]}{item.checkedAt && ` · ${formatTime(item.checkedAt)}`}</p>
                      <p className="hint">{users.length > 0 ? `Kullanan: ${users.map(agentName).join(", ")}` : "Henüz hiçbir ajana verilmedi."}</p>
                      {item.needsLogin && <p>Giriş süresi doldu. Araçlar yeniden giriş yapana kadar kullanılamaz.</p>}
                    </div>
                    <span className="actions">
                      {item.needsLogin ? <Button disabled={action.busy} aria-label={`Yeniden giriş yap: ${item.name}`} onClick={() => void action.run(() => login(item.name, { connection: item.id }))}>Yeniden giriş yap</Button> : <Button disabled={action.busy} aria-label={`Sına: ${item.name}`} onClick={() => void action.run(() => api("POST", `/api/mcp/${item.id}/refresh`), "Sunucu yanıt verdi, araç listesi güncel.")}>Sına</Button>}
                      <Button disabled={action.busy} aria-label={`Kaldır: ${item.name}`} onClick={() => void action.run(() => api("DELETE", `/api/mcp/${item.id}`), "Bağlantı kaldırıldı.")}>Kaldır</Button>
                    </span>
                  </li>
                );
              })}
            </ul>
            <h3>Hazır sunucular</h3>
            <ul className="rows">
              {presets.filter((item) => !item.connected).map((item) => <PresetRow key={item.id} item={item} demo={session.mode === "demo"} login={login} />)}
            </ul>
            {session.mode === "gercek" && (adding ? <><h3>Kendi sunucun</h3><AddServer login={login} done={() => setAdding(false)} /></> : <Button onClick={() => setAdding(true)}>Kendi sunucunu ekle</Button>)}
          </>
        )}
      </Loading>
    </Dialog>
  );
}

const modes: Record<ToolMode | "", string> = { "": "Kapalı", sor: "Her seferinde bana sor", otomatik: "Sormadan kullan" };
const keyOf = (connectionId: string, tool: string) => `${connectionId}/${tool}`;

function ToolForm({ agent, overview }: { agent: Agent; overview: McpOverview }) {
  const saved = Object.fromEntries((overview.agents[agent.id] ?? []).map((item) => [keyOf(item.connectionId, item.tool), item.mode]));
  const [chosen, setChosen] = useState<Record<string, ToolMode | "">>(saved);
  const action = useAction();
  const rows = overview.connections.flatMap((connection) => connection.tools.map((tool) => ({ connection, tool, id: keyOf(connection.id, tool.name) })));
  const changed = rows.some(({ id }) => (chosen[id] ?? "") !== (saved[id] ?? ""));
  const save = () => void action.run(() => api("PUT", `/api/agents/${agent.id}/tools`, {
    tools: rows.flatMap(({ connection, tool, id }) => (chosen[id] ? [{ connectionId: connection.id, tool: tool.name, mode: chosen[id] }] : [])),
  }), "Araçlar kaydedildi.");
  return (
    <Form onSubmit={save}>
      {overview.connections.map((connection) => (
        <fieldset key={connection.id} className="tool-set">
          <legend>{connection.name}</legend>
          <p className="hint">{connection.local ? "Bu bilgisayarda çalışır, girdi dışarı gitmez." : `Girdi ${connection.host} adresine gider.`}{connection.auth === "oturum" && " İşlemler kendi hesabında yapılır."}</p>
          {connection.tools.map((tool) => {
            const id = keyOf(connection.id, tool.name);
            return (
              <Field key={tool.name} label={tool.name} hint={`${tool.description}${tool.automatic ? "" : " Sunucu yalnızca okuduğunu bildirmediği için sormadan kullanılamaz."}`}>
                {(props) => (
                  <select {...props} disabled={agent.status === "archived"} value={chosen[id] ?? ""} onChange={(event) => setChosen((old) => ({ ...old, [id]: event.target.value as ToolMode | "" }))}>
                    {Object.entries(modes).filter(([mode]) => mode !== "otomatik" || tool.automatic).map(([mode, text]) => <option key={mode} value={mode}>{text}</option>)}
                  </select>
                )}
              </Field>
            );
          })}
        </fieldset>
      ))}
      <Problem text={action.error} />
      {rows.length > 0 && agent.status !== "archived" && <Button type="submit" tone="primary" disabled={!changed || action.busy}>Araçları kaydet</Button>}
    </Form>
  );
}

export function AgentTools({ agent }: { agent: Agent }) {
  const source = useConnections();
  const [managing, manage] = useState(false);
  return (
    <section>
      <h2>Bağlı araçlar (MCP)</h2>
      <p className="hint">Araç kullanılan her tur, modele bir istek daha gönderir ve abonelik kotandan düşer. Bir adımda en çok altı çağrı yapılır. Araçların kendisi ücretsizdir.</p>
      <Loading source={source}>
        {(overview) => (
          <>
            {overview.connections.length === 0 && <p className="hint">Bağlı sunucu yok.</p>}
            <ToolForm key={JSON.stringify([overview.agents[agent.id], overview.connections])} agent={agent} overview={overview} />
          </>
        )}
      </Loading>
      <p className="actions"><Button onClick={() => manage(true)}>MCP bağlantılarını yönet</Button></p>
      {managing && <McpDialog onClose={() => manage(false)} />}
    </section>
  );
}

const callLabels: Record<CallView["status"], string> = {
  pending: "İznini bekliyor", running: "Çalışıyor", done: "Tamamlandı", failed: "Başarısız", rejected: "İzin verilmedi",
};

export const isPicture = (file: Pick<StoredFile, "name">) => /\.(png|jpe?g|webp|gif)$/i.test(file.name);

// İçeriği metin olarak gösterilemeyen dosyalar.
export const isBinary = (file: Pick<StoredFile, "name">) => isPicture(file) || /\.(glb|blend)$/i.test(file.name);

export function Downloads({ files, projectId }: { files: Pick<StoredFile, "id" | "name">[]; projectId: string }) {
  return files.map((file) => <p key={file.id}><a href={projectPath(projectId, `/files/${file.id}`)} download={file.name}>{file.name} dosyasını indir</a></p>);
}

export function Pictures({ files, projectId }: { files: Pick<StoredFile, "id" | "name">[]; projectId: string }) {
  if (files.length === 0) return null;
  return (
    <div className="pictures">
      {files.map((file) => {
        const url = projectPath(projectId, `/files/${file.id}`);
        return <a key={file.id} href={url} download={file.name} title="İndir"><img src={url} alt={`Üretilen görsel: ${file.name}`} loading="lazy" /></a>;
      })}
    </div>
  );
}

export function ToolCalls({ calls }: { calls: CallView[] }) {
  const { agentName } = useOffice();
  if (calls.length === 0) return null;
  return (
    <section>
      <h2>Araç çağrıları</h2>
      <ul className="rows">
        {calls.map((call) => (
          <li key={call.id}>
            <details>
              <summary>{agentName(call.agentId)} · {call.connection} · {callLabels[call.status]}</summary>
              <p className="hint">{call.reason}</p>
              <pre tabIndex={0} aria-label="Gönderilen girdi">{call.input}</pre>
              {call.result && <pre tabIndex={0} aria-label="Dönen sonuç">{call.result}</pre>}
            </details>
            {call.links.length > 0 && <span className="actions">{call.links.map((link) => <a key={link} href={link} target="_blank" rel="noopener noreferrer" title={link}>{call.connection} bağlantısını aç</a>)}</span>}
            <span className="hint">{formatTime(call.createdAt)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
