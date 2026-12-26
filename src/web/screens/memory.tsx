import { useEffect, useState } from "react";
import type { MemoryEntry, MemoryFields } from "../../server/projects/memory.ts";
import type { SearchHit } from "../../server/projects/search.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { formatTime, memoryLabels } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { linkTo } from "../route.ts";
import { Button, Check, Dialog, Field, Form, Heading, Loading, Problem } from "../ui.tsx";

const hitLabels: Record<SearchHit["kind"], string> = { memory: "Hafıza", task: "Görev", file: "Dosya" };

function EntryForm({ base, entry, onClose }: { base: string; entry: MemoryEntry | null; onClose(): void }) {
  const [fields, setFields] = useState<MemoryFields>({
    kind: entry?.kind ?? "karar", title: entry?.title ?? "", content: entry?.content ?? "", sensitivity: entry?.sensitivity ?? "normal",
  });
  const set = (change: Partial<MemoryFields>) => setFields((old) => ({ ...old, ...change }));
  const action = useAction();
  const save = () => void action.run(async () => {
    if (entry) await api("PATCH", `${base}/${entry.id}`, { expectedVersion: entry.version, changes: fields });
    else await api("POST", base, fields);
    onClose();
  }, "Kayıt saklandı.");
  return (
    <Dialog title={entry ? "Kaydı düzenle" : "Yeni kayıt"} onClose={onClose}>
      <Form onSubmit={save}>
        <Field label="Başlık">{(props) => <input {...props} required maxLength={200} value={fields.title} onChange={(event) => set({ title: event.target.value })} />}</Field>
        <Field label="Tür">
          {(props) => (
            <select {...props} value={fields.kind} onChange={(event) => set({ kind: event.target.value as MemoryFields["kind"] })}>
              {Object.entries(memoryLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          )}
        </Field>
        <Field label="İçerik">{(props) => <textarea {...props} required rows={6} maxLength={20_000} value={fields.content} onChange={(event) => set({ content: event.target.value })} />}</Field>
        <Check checked={fields.sensitivity === "gizli"} onChange={(on) => set({ sensitivity: on ? "gizli" : "normal" })}>Gizli: ajanlara hiç gönderme</Check>
        <Problem text={action.error} />
        <Button type="submit" tone="primary" disabled={action.busy}>Kaydet</Button>
      </Form>
    </Dialog>
  );
}

export function MemoryScreen() {
  const { project, agentName } = useOffice();
  const [scope, setScope] = useState<"project" | "company">("project");
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<MemoryEntry | "new" | null>(null);
  const base = scope === "project" ? projectPath(project.id, "/memory") : "/api/memory";
  const entries = useData<MemoryEntry[]>(base);
  const hits = useData<SearchHit[]>(query ? projectPath(project.id, `/search?q=${encodeURIComponent(query)}`) : null);
  const action = useAction();
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(text.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [text]);

  return (
    <>
      <Heading actions={<Button onClick={() => setEditing("new")}>Yeni kayıt</Button>}>Hafıza</Heading>
      <Field label="Bu projede ara" hint="Hafıza kayıtları, görevler ve dosyalar birlikte aranır.">
        {(props) => <input {...props} type="search" maxLength={200} value={text} onChange={(event) => setText(event.target.value)} />}
      </Field>
      {query && (
        <section aria-label="Arama sonuçları">
          <Loading source={hits}>
            {(items) => (
              <>
                <p role="status">{items.length === 0 ? "Eşleşen kayıt yok. Sözcüğün başını yazmayı dene." : `${items.length} sonuç`}</p>
                <ul className="rows">
                  {items.map((hit) => (
                    <li key={hit.kind + hit.id}>
                      <div>
                        <p><strong>{hit.kind === "task" ? <a href={linkTo(project.id, "gorevler", hit.id)}>{hit.title}</a> : hit.kind === "file" ? <a href={linkTo(project.id, "arsiv")}>{hit.title}</a> : hit.title}</strong></p>
                        <p>{hit.excerpt}</p>
                        <p className="hint">{hitLabels[hit.kind]}{hit.projectId === null && " · Şirket geneli"}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Loading>
        </section>
      )}
      <div className="toolbar">
        <div className="switch" role="group" aria-label="Kayıt kapsamı">
          <Button aria-pressed={scope === "project"} onClick={() => setScope("project")}>{project.name}</Button>
          <Button aria-pressed={scope === "company"} onClick={() => setScope("company")}>Şirket geneli</Button>
        </div>
        <Check checked={archived} onChange={setArchived}>Arşivdekileri göster</Check>
      </div>
      <Problem text={action.error} />
      <Loading source={entries}>
        {(all) => {
          const items = all.filter((entry) => archived || entry.status === "active");
          return items.length === 0 ? <p className="hint">Kayıt yok. Kararları ve tercihlerini ekledikçe ajanlar bunları dikkate alır.</p> : (
            <ul className="rows">
              {items.map((entry) => (
                <li key={entry.id}>
                  <div>
                    <h2>{entry.title}</h2>
                    <p className="text">{entry.content}</p>
                    <p className="hint">
                      {memoryLabels[entry.kind]} · {formatTime(entry.updatedAt)}{entry.agentId && ` · ${agentName(entry.agentId)}`}
                      {entry.sensitivity === "gizli" && " · Gizli"}{entry.status === "archived" && " · Arşivde"}
                    </p>
                  </div>
                  <span className="actions">
                    {entry.status === "active" && <Button aria-label={`Düzenle: ${entry.title}`} onClick={() => setEditing(entry)}>Düzenle</Button>}
                    {entry.status === "active" && scope === "project" && entry.sensitivity === "normal" && (
                      <Button aria-label={`Şirkete kopyala: ${entry.title}`} disabled={action.busy}
                        onClick={() => void action.run(() => api("POST", `${base}/${entry.id}/promote`), "Kayıt şirket geneline kopyalandı.")}>Şirkete kopyala</Button>
                    )}
                    <Button aria-label={`${entry.status === "active" ? "Arşivle" : "Geri al"}: ${entry.title}`} disabled={action.busy}
                      onClick={() => void action.run(() => api("PUT", `${base}/${entry.id}/status`, { status: entry.status === "active" ? "archived" : "active" }), "Kayıt güncellendi.")}>
                      {entry.status === "active" ? "Arşivle" : "Geri al"}
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          );
        }}
      </Loading>
      {editing && <EntryForm base={base} entry={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
