import { describeSettings } from "../../server/providers/models.ts";
import { sendOnEnter } from "../ui.tsx";
import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "../../server/tasks/report.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { Icon } from "../icons.tsx";
import { formatTime, managerId } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { Prose } from "../prose.tsx";
import { linkTo, navigate } from "../route.ts";
import { Downloads, isPicture, Pictures } from "./connections.tsx";
import { Avatar } from "../staff.tsx";
import { Button, Field, Form, Heading, Loading, Problem, Status } from "../ui.tsx";

export function QuickChat({ agentId }: { agentId: string }) {
  const { project, desks, selectChatAgent } = useOffice();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const desk = desks.find((item) => item.agent.id === agentId) ?? desks.find((item) => item.agent.id === managerId) ?? desks[0];
  const [visited, setVisited] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) (box.current?.querySelector("textarea") ?? box.current?.querySelector("select"))?.focus({ preventScroll: true });
    else if (visited) button.current?.focus({ preventScroll: true });
  }, [open, visited]);
  if (!desk) return null;
  const { agent } = desk;
  return (
    <div className="quick-chat" onKeyDown={(event) => {
      if (open && event.key === "Escape") { event.stopPropagation(); setOpen(false); }
    }}>
      {visited && (
        <div className="chat-window" ref={box} role="region" aria-label="Hızlı görüşme" hidden={!open}>
          <div className="chat-head">
            <Avatar id={agent.id} tone={desk.tone} />
            <div><strong>{agent.name}</strong><br /><span className="status" data-status={desk.tone}>{desk.state}</span></div>
            <a className="icon-button" title="Görüşmeyi genişlet" aria-label="Görüşmeyi genişlet" href={linkTo(project.id, "gorusme", agent.id)}><Icon name="genislet" /></a>
            <Button className="icon-button" aria-label="Görüşmeyi gizle" title="Gizle" onClick={() => setOpen(false)}><Icon name="gizle" /></Button>
          </div>
          <Chat agentId={agent.id} onSelect={selectChatAgent} visible={open} />
        </div>
      )}
      {!open && <Button ref={button} className="chat-launch" tone="primary" aria-label="Hızlı görüşmeyi aç" title={agent.name + " ile görüş"}
        onClick={() => { setVisited(true); setOpen(true); }}><Icon name="gorusme" /></Button>}
    </div>
  );
}

export function Chat({ agentId, onSelect, visible = true }: { agentId: string | null; onSelect?(id: string): void; visible?: boolean }) {
  const { project, agents, session } = useOffice();
  const agent = agents.find((item) => item.id === (agentId ?? managerId));
  const path = agent ? projectPath(project.id, `/agents/${agent.id}/messages`) : null;
  const messages = useData<ChatMessage[]>(visible ? path : null);
  const end = useRef<HTMLLIElement>(null);
  const last = messages.data?.at(-1);
  // Yeni tarayıcılarda scrollIntoView bir değer döndürür. React bunu temizlik işlevi sanmasın diye gövde içinde çağrılır.
  useEffect(() => {
    if (onSelect) {
      const list = end.current?.parentElement;
      if (list) list.scrollTop = list.scrollHeight;
    } else end.current?.scrollIntoView({ block: "nearest" });
  }, [last?.taskId, last?.reply, visible, onSelect]);

  return (
    <>
      {!onSelect && <Heading>Görüşme</Heading>}
      <Field label="Görüşülecek ajan">
        {(props) => (
          <select {...props} value={agent?.id ?? ""} onChange={(event) => {
            if (onSelect) onSelect(event.target.value);
            else navigate(linkTo(project.id, "gorusme", event.target.value));
          }}>
            {!agent && <option value="">Ajan bulunamadı</option>}
            {agents.filter((item) => item.status !== "archived" || item.id === agent?.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        )}
      </Field>
      {!onSelect && agent && <p className="hint">{describeSettings(agent.provider, agent.inference)} · <a href={linkTo(project.id,"ajanlar",agent.id)}>Model ve efor ayarları</a></p>}
      {onSelect ? <p className="hint">{project.name} · {session.mode === "demo" ? "Demo, kota harcamaz" : "Her ileti bir model isteği sayılır."}{agent && <><br/>{describeSettings(agent.provider,agent.inference)}</>}</p> : <p className="hint">Geçmiş yalnızca {project.name} projesine aittir. Ajan son altı yanıtı hatırlar. Her ileti bir model isteği sayılır.</p>}
      {agent && (
        <Loading source={messages}>
          {(items) => items.length === 0
            ? <p className="hint">Bu projede {agent.name} ile henüz görüşülmedi.</p>
            : (
              <ol className="chat" aria-label={`${agent.name} ile görüşme`}>
                {items.map((item, index) => (
                  <li key={item.taskId} ref={index === items.length - 1 ? end : undefined}>
                    <div className="mine"><p className="who">Sen · {formatTime(item.createdAt)}</p><p className="text">{item.text}</p></div>
                    <div className="theirs">
                      <Avatar id={agent.id} />
                      <p className="who">{agent.name}</p>
                      <Pictures files={item.files.filter(isPicture)} projectId={project.id} />
                      <Downloads files={item.files.filter((file) => !isPicture(file))} projectId={project.id} />
                      {item.reply ? <Prose text={item.reply} /> : (
                        <p>{item.status === "running" && <span className="typing" aria-hidden="true"><i /><i /><i /></span>}<Status value={item.status} /> {item.detail} <a href={linkTo(project.id, "gorevler", item.taskId)}>Ayrıntı</a></p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
        </Loading>
      )}
      {agent?.status === "active" && project.status === "active"
        ? (
          <Composer key={agent.id} name={agent.name} path={path!} compact={!!onSelect} />
        )
        : agent && <p className="hint">Etkin olmayan ajana veya arşivdeki projeye yeni ileti gönderilemez.</p>}
    </>
  );
}

// Ajan değiştiğinde yalnızca ileti alanı yenilenir. Seçim listesi klavye odağını korur.
function Composer({ name, path, compact }: { name: string; path: string; compact: boolean }) {
  const [text, setText] = useState("");
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const action = useAction();
  const send = () => void action.run(async () => {
    await api("POST", path, { text, requestKey });
    setText("");
    setRequestKey(crypto.randomUUID());
  }, "İleti gönderildi.");

  return (
    <Form className="quick" onSubmit={send}>
      <Field label={`${name} için ileti`}>
        {(props) => <textarea onKeyDown={sendOnEnter} title="Enter ile gönder, Shift + Enter ile yeni satıra geç" {...props} required rows={compact ? 2 : 3} readOnly={action.busy} placeholder={compact ? "İletini yaz…" : undefined} maxLength={4_000} value={text} onChange={(event) => setText(event.target.value)} />}
      </Field>
      <Button type="submit" tone="primary" disabled={action.busy || !text.trim()} aria-label="Gönder">{compact ? <Icon name="gonder" /> : "Gönder"}</Button>
      <Problem text={action.error} />
    </Form>
  );
}
