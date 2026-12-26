import { ModelFields, TeamModels } from "./model-settings.tsx";
import { describeSettings, levels } from "../../server/providers/models.ts";
import { Specialists } from "./specialists.tsx";
import { AgentPrompt, PromptDialog } from "./prompts.tsx";
import { AgentTools, McpDialog, useConnections } from "./connections.tsx";
import { Development } from "./growth.tsx";
import { useState } from "react";
import type { Agent, AgentFields, AgentStatus, AgentVersion } from "../../server/office/agents.ts";
import { recommendationOf } from "../../server/office/recommend.ts";
import type { Permission } from "../../server/office/permissions.ts";
import type { RunView } from "../../server/tasks/report.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { agentStatusLabels, formatTime, permissionLabels, providerLabels } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { Menu } from "../menu.tsx";
import { linkTo } from "../route.ts";
import { Avatar } from "../staff.tsx";
import { Button, Check, Dialog, Field, Form, Heading, Loading, Problem } from "../ui.tsx";

// Yön genel bir eğilimdir. Farkın küçük olduğu rolde bu açıkça yazar.
function Advice({ agent }: { agent: Agent }) {
  const advice = recommendationOf(agent);
  if (!advice) return <p className="advice">Öneri yok, rolü sen ekledin.</p>;
  return (
    <p className="advice" data-provider={advice.provider}>
      <strong>Önerilen: {providerLabels[advice.provider]}</strong>{advice.close && " · fark az"}{advice.provider === agent.provider && " · seçili"}
      <span>{advice.reason}</span>
    </p>
  );
}

function AgentForm({ initial, submitLabel, onSubmit }: { initial: AgentFields; submitLabel: string; onSubmit(fields: AgentFields): Promise<unknown> }) {
  const { departments } = useOffice();
  const [fields, setFields] = useState(initial);
  const action = useAction();
  const set = (change: Partial<AgentFields>) => setFields((old) => ({ ...old, ...change }));
  return (
    <Form onSubmit={() => void action.run(() => onSubmit(fields), "Ajan kaydedildi.")}>
      <Field label="Ad">{(props) => <input {...props} required maxLength={80} value={fields.name} onChange={(event) => set({ name: event.target.value })} />}</Field>
      <Field label="Departman">
        {(props) => (
          <select {...props} value={fields.departmentId} onChange={(event) => set({ departmentId: event.target.value })}>
            {departments.filter((item) => item.status === "active" || item.id === fields.departmentId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        )}
      </Field>
      <Field label="Uzmanlık">{(props) => <input {...props} required maxLength={200} value={fields.expertise} onChange={(event) => set({ expertise: event.target.value })} />}</Field>
      <Field label="Çalışma talimatı" hint="Ajana her görevde verilir. Yetki veya onay kurallarını değiştirmez.">
        {(props) => <textarea {...props} required maxLength={4_000} rows={12} value={fields.instruction} onChange={(event) => set({ instruction: event.target.value })} />}
      </Field>
      <ModelFields value={fields} change={set} />
      <Problem text={action.error} />
      <div className="actions"><Button type="submit" tone="primary" disabled={action.busy}>{submitLabel}</Button></div>
    </Form>
  );
}

function Permissions({ agent, ceiling }: { agent: Agent; ceiling: Permission[] }) {
  const { session, project } = useOffice();
  const [chosen, setChosen] = useState<Permission[]>(agent.permissions);
  const [requested, setRequested] = useState(false);
  const action = useAction();
  const wider = chosen.some((item) => !ceiling.includes(item));
  const changed = chosen.length !== agent.permissions.length || chosen.some((item) => !agent.permissions.includes(item));

  const save = () => void action.run(async () => {
    if (wider) {
      await api("POST", `/api/agents/${agent.id}/permission-request`, { expectedVersion: agent.version, permissions: chosen });
      setRequested(true);
    } else {
      await api("PATCH", `/api/agents/${agent.id}`, { expectedVersion: agent.version, changes: { permissions: chosen } });
    }
  }, wider ? "Onay isteği açıldı." : "Yetkiler kaydedildi.");

  return (
    <Form onSubmit={save}>
      <fieldset>
        <legend>Yetkiler</legend>
        {session.permissions.map((item) => (
          <Check key={item} checked={chosen.includes(item)} onChange={(on) => {
            setRequested(false);
            setChosen((old) => (on ? [...old, item] : old.filter((other) => other !== item)));
          }}>{permissionLabels[item]}{!ceiling.includes(item) && " (onay gerekir)"}</Check>
        ))}
      </fieldset>
      <p className="hint">Yetki vermek dosya, komut veya internet erişimi açmaz. İnternet yalnızca aşağıda seçtiğin bağlı araçlarla ve uygulama üzerinden kullanılır. <a href={linkTo(project.id, "ayarlar")}>Ajanlar ne yapabilir?</a></p>
      <Problem text={action.error} />
      {requested && <p role="status">İstek açıldı. <a href={linkTo(project.id, "onaylar")}>Onaylar ekranında karar ver</a></p>}
      {agent.status !== "archived" && <Button type="submit" disabled={!changed || action.busy || requested}>{wider ? "Onay isteği aç" : "Yetkileri kaydet"}</Button>}
    </Form>
  );
}

function AgentPage({ id }: { id: string }) {
  const { project } = useOffice();
  const agent = useData<Agent & { versions: AgentVersion[] }>(`/api/agents/${encodeURIComponent(id)}`);
  const runs = useData<RunView[]>(projectPath(project.id, `/agents/${encodeURIComponent(id)}/runs`));
  const action = useAction();
  const setStatus = (status: AgentStatus, done: string) => void action.run(() => api("PUT", `/api/agents/${id}/status`, { status }), done);
  return (
    <>
      <p className="back"><a href={linkTo(project.id, "ajanlar")}>Bütün ajanlar</a></p>
      <Heading>{agent.data?.name ?? "Ajan"}</Heading>
      <Loading source={agent}>
        {(item) => (
          <>
            <div className="summary">
              <Avatar id={item.id} />
              <span className="status" data-status={item.status}>{agentStatusLabels[item.status]}</span>
              <span>Sürüm {item.version}</span>
              {item.status === "active" && <Button disabled={action.busy} onClick={() => setStatus("disabled", "Ajan kapatıldı.")}>Kapat</Button>}
              {item.status !== "active" && <Button disabled={action.busy} onClick={() => setStatus("active", "Ajan etkinleştirildi.")}>Etkinleştir</Button>}
              {item.status !== "archived" && <Button disabled={action.busy} onClick={() => setStatus("archived", "Ajan arşivlendi.")}>Arşivle</Button>}
              <a className="button" href={linkTo(project.id, "gorusme", item.id)}>Görüş</a>
            </div>
            <Problem text={action.error} />
            {item.status !== "active" && <p className="hint">Etkin olmayan ajan yeni görev almaz, geçmişi korunur.</p>}
            <Development id={item.id}/>
            <div className="split">
              <section>
                <h2>Bilgiler</h2>
                {item.status === "archived" ? <p className="text">{item.instruction}</p> : (
                  <AgentForm key={item.version} submitLabel="Değişiklikleri kaydet"
                    initial={{ name: item.name, departmentId: item.departmentId, expertise: item.expertise, instruction: item.instruction, provider: item.provider, inference: item.inference }}
                    onSubmit={(changes) => api("PATCH", `/api/agents/${item.id}`, { expectedVersion: item.version, changes })} />
                )}
              </section>
              <section>
                <Permissions key={item.version} agent={item} ceiling={[...item.versions.at(-1)!.permissions, ...item.permissions]} />
              </section>
            </div>
            <section>
              <h2>Prompt</h2>
              <AgentPrompt agent={item} />
            </section>
            <AgentTools agent={item} />
            <section>
              <h2>Bu projedeki çalışmaları</h2>
              <Loading source={runs}>
                {(items) => items.length === 0 ? <p className="hint">Bu projede henüz çalışmadı.</p> : (
                  <ul className="rows">{items.slice(0, 20).map((run) => <li key={run.id}><span>{run.summary ?? run.detail ?? "Sonuç yok"}</span><span className="hint">{formatTime(run.startedAt)} · sürüm {run.agentVersion} · {run.model}{run.effort && " · " + levels[run.effort as keyof typeof levels]}</span></li>)}</ul>
                )}
              </Loading>
            </section>
            <section>
              <h2>Sürüm geçmişi</h2>
              <ul className="rows">
                {item.versions.map((version) => (
                  <li key={version.version}>
                    <details>
                      <summary>Sürüm {version.version} · {formatTime(version.createdAt)}</summary>
                      <p className="text">{version.instruction}</p>
                      <p className="hint">{providerLabels[version.provider]} · {describeSettings(version.provider,version.inference)} · {version.permissions.map((name) => permissionLabels[name]).join(", ") || "Yetki yok"}</p>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </Loading>
    </>
  );
}

function Departments() {
  const { departments } = useOffice();
  const [editing, setEditing] = useState<{ id: string | null; name: string } | null>(null);
  const action = useAction();
  const save = () => void action.run(async () => {
    if (editing!.id) await api("PATCH", `/api/departments/${editing!.id}`, { name: editing!.name });
    else await api("POST", "/api/departments", { name: editing!.name });
    setEditing(null);
  }, "Departman kaydedildi.");
  return (
    <section>
      <h2>Departmanlar</h2>
      <Problem text={editing ? null : action.error} />
      <ul className="rows">
        {departments.map((item) => (
          <li key={item.id}>
            <span>{item.name}{item.status === "archived" && " (arşivde)"}</span>
            <span className="actions">
              <Button aria-label={`Adını değiştir: ${item.name}`} onClick={() => { action.clear(); setEditing(item); }}>Adını değiştir</Button>
              <Button aria-label={`${item.status === "active" ? "Arşivle" : "Geri al"}: ${item.name}`} disabled={action.busy}
                onClick={() => void action.run(() => api("PATCH", `/api/departments/${item.id}`, { status: item.status === "active" ? "archived" : "active" }), "Departman güncellendi.")}>
                {item.status === "active" ? "Arşivle" : "Geri al"}
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <Button onClick={() => { action.clear(); setEditing({ id: null, name: "" }); }}>Departman ekle</Button>
      {editing && (
        <Dialog title={editing.id ? "Departman adını değiştir" : "Departman ekle"} onClose={() => setEditing(null)}>
          <Form onSubmit={save}>
            <Field label="Departman adı">{(props) => <input {...props} required maxLength={80} value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />}</Field>
            <Problem text={action.error} />
            <Button type="submit" tone="primary" disabled={action.busy}>Kaydet</Button>
          </Form>
        </Dialog>
      )}
    </section>
  );
}

export function Agents({ id }: { id: string | null }) {
  const { project, agents, departments, desks } = useOffice();
  const [modelsOpen, showModels] = useState(false);
  const [managing, manage] = useState(false);
  const [reading, read] = useState<Agent | null>(null);
  const tools = useConnections().data;
  const toolNames = (agentId: string) => [...new Set((tools?.agents[agentId] ?? []).map((item) => tools!.connections.find((entry) => entry.id === item.connectionId)?.name))].join(", ");
  const [adding, setAdding] = useState(false);
  const [preset, setPreset] = useState<AgentFields|null>(null);
  const action = useAction();
  const [notice, setNotice] = useState("");
  const switchAll = (provider: Agent["provider"] | null) => void action.run(async () => {
    setNotice("");
    const { changed } = provider ? await api<{ changed: number }>("PUT", "/api/agents/provider", { provider })
      : await api<{ changed: number }>("PUT", "/api/agents/provider/recommended");
    setNotice(`${changed} ajan ${provider ? providerLabels[provider] : "önerilen"} sağlayıcısına geçti.`);
  });
  const choices = ([null, "codex", "claude"] as const).map((provider) => {
    const count = agents.filter((agent) => agent.status !== "archived" && agent.provider !== (provider ?? recommendationOf(agent)?.provider ?? agent.provider)).length;
    return { label: provider ? providerLabels[provider] : "Önerilen", hint: count > 0 ? `${count} ajan değişir` : "Değişecek ajan yok", disabled: count === 0, run: () => switchAll(provider) };
  });
  if (id) return <AgentPage key={id} id={id} />;
  return (
    <>
      <Heading actions={<>
        <Button onClick={()=>showModels(true)}>Model ve efor</Button>
        <Button onClick={() => manage(true)}>MCP bağlantıları</Button>
        <Menu label="Tümünü geçir" items={choices} disabled={action.busy} />
        <Button tone="primary" onClick={() => {setPreset(null);setAdding(true);}}>Ajan ekle</Button>
      </>}>Ajanlar</Heading>
      <p className="hint">Toplu seçim arşiv dışındaki ajanları kapsar. Çalışan denemeler aynı sağlayıcıyla biter. Bekleyen işler yeniden onay isteyebilir. Geçen ajan yeni sağlayıcının varsayılan modelini alır.</p>
      <p className="hint">Öneri, iki sağlayıcının benzer güçteki modellerinin genel güçlü yönlerine dayanır, bu ofiste ölçülmedi. “Fark az” yazan rolde model ve efor seçimi daha belirleyicidir.</p>
      <Problem text={action.error} />
      {managing && <McpDialog onClose={() => manage(false)} />}
      {reading && <PromptDialog agent={agents.find((item) => item.id === reading.id) ?? reading} onClose={() => read(null)} />}
      {modelsOpen && <TeamModels close={()=>showModels(false)} done={text=>{setNotice(text);showModels(false);}}/>}
      <Specialists start={role=>{setPreset(role);setAdding(true);}}/>
      {notice && <p role="status">{notice}</p>}
      {departments.filter((room) => agents.some((agent) => agent.departmentId === room.id)).map((room) => (
        <section key={room.id} className="crew" data-room={room.id}>
          <h2>{room.name}</h2>
          <ul className="people">
            {agents.filter((agent) => agent.departmentId === room.id).map((agent) => {
              const desk = desks.find((item) => item.agent.id === agent.id);
              return (
                <li key={agent.id} className="person" data-status={desk?.tone ?? "off"}>
                  <Avatar id={agent.id} tone={desk?.tone ?? "off"} />
                  <div>
                    <p><a className="person-name" href={linkTo(project.id, "ajanlar", agent.id)}>{agent.name}</a></p>
                    <p className="person-skill">{agent.expertise}</p>
                    <p className="person-state"><span className="status" data-status={desk?.tone ?? "off"}>{desk?.state ?? agentStatusLabels[agent.status]}</span><span>{providerLabels[agent.provider]}</span></p>
                    <p className="hint">{describeSettings(agent.provider,agent.inference)}</p>
                    <Advice agent={agent} />
                    {toolNames(agent.id) && <p className="hint">Araç: {toolNames(agent.id)}</p>}
                    <p className="person-tools"><Button aria-label={`Promptu gör: ${agent.name}`} onClick={() => read(agent)}>Promptu gör</Button></p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <Departments />
      {adding && (
        <Dialog title="Ajan ekle" onClose={() => setAdding(false)}>
          <p className="hint">Yeni ajan yetkisiz başlar. Yetkilerini kaydettikten sonra kendi sayfasından isteyebilirsin.</p>
          <AgentForm submitLabel="Ajanı ekle" initial={preset??{ name: "", departmentId: departments.find((item) => item.status === "active")!.id, expertise: "", instruction: "", provider: "claude" }}
            onSubmit={async (fields) => {
              const agent = await api<Agent>("POST", "/api/agents", fields);
              setAdding(false);
              location.hash = linkTo(project.id, "ajanlar", agent.id);
            }} />
        </Dialog>
      )}
    </>
  );
}
