import { sendOnEnter } from "../ui.tsx";
import { useState } from "react";
import type { Approval } from "../../server/approvals/approvals.ts";
import type { TaskDetail, TaskListItem } from "../../server/tasks/report.ts";
import { api, projectPath } from "../api.ts";
import type { QueueState } from "../app.tsx";
import { useOffice } from "../context.ts";
import { attention, finished, firstLine, formatTime, providerLabels } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { linkTo } from "../route.ts";
import { Avatar, isWaiting, isWorking } from "../staff.tsx";
import { Button, Field, Form, Heading, Loading, Problem } from "../ui.tsx";
import { TaskCard } from "./tasks.tsx";
import type { ProviderSummary } from "./usage.tsx";

// Hiç hesap teyit edilmemiş yeni kurulumda ilk adımları gösterir.
function FirstSteps() {
  const { project, session } = useOffice();
  const usage = useData<ProviderSummary[]>("/api/usage");
  if (session.mode !== "gercek" || !usage.data || usage.data.some((item) => item.confirmation.valid || item.events.length > 0)) return null;
  return (
    <section className="first-steps">
      <h2>Kendi hesabınla başla</h2>
      <p>Ajanlar, bu bilgisayardaki resmî Claude Code ve Codex uygulamalarını senin aboneliğinle kullanır. Biri yeterlidir.</p>
      <ol>
        <li>AI Office klasöründeki <strong>hesap-bagla.cmd</strong> ile Claude veya ChatGPT hesabına giriş yap.</li>
        <li><strong>Kullanım ve hesap</strong> ekranında planını gör ve ek ücretli kullanımın kapalı olduğunu teyit et.</li>
        <li>Buradan ilk görevini ver.</li>
      </ol>
      <a className="button" href={linkTo(project.id, "kullanim")}>Hesabımı bağla</a>
    </section>
  );
}

// Ofisin anlık özeti: kaç kişi çalışıyor ve hangi departmanda kimler var.
function Pulse() {
  const { project, desks, departments } = useOffice();
  const active = desks.filter((desk) => desk.agent.status === "active");
  const working = active.filter(isWorking).length;
  const waiting = active.filter(isWaiting).length;
  return (
    <section>
      <h2>Ofis şu an</h2>
      <dl className="figures">
        <div data-status="running"><dt>Çalışıyor</dt><dd>{working}</dd></div>
        <div data-status="waiting_user"><dt>Seni bekliyor</dt><dd>{waiting}</dd></div>
        <div data-status="idle"><dt>Müsait</dt><dd>{active.filter((desk) => !desk.activity).length}</dd></div>
      </dl>
      <ul className="room-tiles">
        {departments.filter((item) => item.status === "active").map((room) => {
          const mine = active.filter((desk) => desk.agent.departmentId === room.id);
          const busy = mine.filter(isWorking).length;
          return (
            <li key={room.id}>
              <a className="room-tile" data-room={room.id} data-busy={busy > 0} href={linkTo(project.id, "ofis", mine.find(isWorking)?.agent.id ?? mine[0]?.agent.id)}>
                <span className="room-name">{room.name}</span>{" "}
                <span className={busy ? "room-state status" : "room-state"} data-status={busy ? "running" : undefined}>{busy > 0 ? `${busy} çalışıyor` : `${mine.length} ajan`}</span>
                <span className="faces">{mine.map((desk) => <Avatar key={desk.agent.id} id={desk.agent.id} tone={desk.tone} />)}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Overview() {
  const { project } = useOffice();
  const tasks = useData<TaskListItem[]>(projectPath(project.id, "/tasks"));
  const queue = useData<QueueState>("/api/queue");
  const approvals = useData<Approval[]>("/api/approvals");
  const [request, setRequest] = useState("");
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const action = useAction();

  const submit = () => void action.run(async () => {
    await api<TaskDetail>("POST", projectPath(project.id, "/tasks"), { request, requestKey });
    setRequest("");
    setRequestKey(crypto.randomUUID());
  }, "Görev Genel Müdür’e verildi.");

  const pending = approvals.data?.filter((item) => item.status === "pending") ?? [];
  return (
    <>
      <Heading>Genel bakış</Heading>
      <FirstSteps />
      <div className="hero">
        {project.status === "active" && (
          <Form className="console" onSubmit={submit}>
            <Avatar id="genel-mudur" />
            <Field label="Genel Müdür’e görev ver" hint="İşi böler, uygun ajanlara dağıtır ve sonucu burada toplar.">
              {(props) => <textarea onKeyDown={sendOnEnter} title="Enter ile gönder, Shift + Enter ile yeni satıra geç" {...props} required rows={4} maxLength={8_000} value={request} onChange={(event) => setRequest(event.target.value)} />}
            </Field>
            <Button type="submit" tone="primary" disabled={action.busy}>Görevi ver</Button>
            <Problem text={action.error} />
          </Form>
        )}
        <Pulse />
      </div>
      <Loading source={tasks}>
        {(items) => {
          const waiting = items.filter((task) => attention.includes(task.status));
          const open = items.filter((task) => !finished.includes(task.status) && !attention.includes(task.status));
          const done = items.filter((task) => task.status === "completed").slice(0, 5);
          const pauses = queue.data?.pauses ?? [];
          return (
            <div className="columns">
              <section>
                <h2>Seni bekleyenler</h2>
                {waiting.length + pending.length + pauses.length === 0 && <p className="hint">Şu an karar vermen gereken bir şey yok.</p>}
                <ul className="stack">
                  {pending.map((item) => <li key={item.id}><a className="card" href={linkTo(project.id, "onaylar")}><span className="card-title">{item.preview.title}</span><span className="card-meta">Onay bekliyor</span></a></li>)}
                  {pauses.map((item) => (
                    <li key={item.provider}>
                      <a className="card" href={linkTo(project.id, "kullanim")}>
                        <span className="card-title">{providerLabels[item.provider]} duraklatıldı</span>
                        <span className="card-meta">{item.reason}{item.retryAt && ` Beklenen açılış: ${formatTime(item.retryAt)}`}</span>
                      </a>
                    </li>
                  ))}
                  {waiting.map((task) => <li key={task.id}><TaskCard task={task} /></li>)}
                </ul>
              </section>
              <section>
                <h2>Süren işler</h2>
                {open.length === 0 && <p className="hint">Ofis boşta. Yukarıdan bir görev verebilirsin.</p>}
                <ul className="stack">{open.map((task) => <li key={task.id}><TaskCard task={task} /></li>)}</ul>
              </section>
              <section>
                <h2>Son teslimler</h2>
                {done.length === 0 && <p className="hint">Tamamlanan görevler burada görünür.</p>}
                <ul className="stack">
                  {done.map((task) => (
                    <li key={task.id}>
                      <a className="card" href={linkTo(project.id, "gorevler", task.id)}>
                        <Avatar id={task.agentId} />
                        <span className="card-title">{firstLine(task.request)}</span>
                        <span className="card-meta">{task.finishedAt && formatTime(task.finishedAt)}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          );
        }}
      </Loading>
    </>
  );
}
