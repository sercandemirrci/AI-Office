import { sendOnEnter } from "../ui.tsx";
import { useRef, useState } from "react";
import type { StoredFile } from "../../server/projects/files.ts";
import type { LogLine, StepView, TaskDetail, TaskListItem } from "../../server/tasks/report.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { Icon } from "../icons.tsx";
import { Workbench } from "./workbench.tsx";
import { useGlide } from "../effects.tsx";
import {
  attention, finished, firstLine, formatClock, formatDuration, formatNumber, formatTime, managerId, priorityLabels, scenarioLabels, statusLabels, type WorkStatus,
} from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { Prose } from "../prose.tsx";
import { linkTo } from "../route.ts";
import { Avatar } from "../staff.tsx";
import { Button, Check, Dialog, Field, Form, Heading, Loading, Problem, Progress, Status } from "../ui.tsx";
import { TaskSends } from "./channels.tsx";
import { Downloads, isPicture, Pictures, ToolCalls } from "./connections.tsx";

const columns: { title: string; statuses: WorkStatus[]; empty: string }[] = [
  { title: "Sırada", statuses: ["planning", "queued"], empty: "Sırada iş yok." },
  { title: "Çalışıyor", statuses: ["running"], empty: "Şu an çalışan yok." },
  { title: "Kontrolde", statuses: ["reviewing"], empty: "Kontrol edilen iş yok." },
  { title: "Bekliyor", statuses: attention, empty: "Seni bekleyen iş yok." },
  { title: "Tamamlandı", statuses: ["completed"], empty: "Henüz teslim yok." },
  { title: "Sonuçlanmadı", statuses: ["failed", "cancelled"], empty: "Başarısız iş yok." },
];
const columnLimit = 25;

export function TaskCard({ task, showStatus = true }: { task: TaskListItem; showStatus?: boolean }) {
  const { agentName } = useOffice();
  return (
    <a className="card" data-status={task.status} href={linkTo(task.projectId, "gorevler", task.id)}>
      <Avatar id={task.agentId} />
      <span className="card-title">{firstLine(task.request)}</span>
      <span className="card-meta">{agentName(task.agentId)}{task.stepsTotal > 1 && ` · ${task.stepsDone}/${task.stepsTotal} adım`}{task.priority === 1 && " · Yüksek öncelik"}</span>
      {showStatus && <Status value={task.status} />}
      {!finished.includes(task.status) && <Progress done={task.stepsDone} total={task.stepsTotal} live={task.status === "running" || task.status === "reviewing"} />}
    </a>
  );
}

function BoardCard({ task, showStatus }: { task: TaskListItem; showStatus: boolean }) {
  const action = useAction();
  const removable = finished.includes(task.status);
  const path = projectPath(task.projectId, "/tasks/" + task.id);
  return (
    <li data-glide={task.id} className="board-card">
      <TaskCard task={task} showStatus={showStatus} />
      <div className="card-tools">
        <time dateTime={task.createdAt}>{formatTime(task.createdAt)}</time>
        {removable
          ? <Button className="icon-button remove-task" disabled={action.busy} title="Silme onayı iste"
              aria-label={"Görevi sil: " + firstLine(task.request)} onClick={() => void action.run(async () => {
                await api("POST", path + "/delete-request");
                location.hash = linkTo(task.projectId, "onaylar");
              }, "Silme isteği açıldı.")}><Icon name="sil" /></Button>
          : <a href={linkTo(task.projectId, "gorevler", task.id)}>{task.status === "running" || task.status === "reviewing" ? "Canlı izle" : "İncele"}</a>}
      </div>
      <Problem text={action.error} />
    </li>
  );
}

function Board({ items, filter }: { items: TaskListItem[]; filter: string }) {
  const [limits, setLimits] = useState<Record<string, number>>({});
  const board = useRef<HTMLDivElement>(null);
  useGlide(board);
  return (
    <div className="kanban" data-filtered={!!filter} ref={board}>
      {columns.filter((column) => !filter || column.title === filter).map((column) => {
        const limit = limits[column.title] ?? columnLimit;
        const mine = items.filter((task) => column.statuses.includes(task.status));
        return (
          <section key={column.title} data-status={mine.length > 0 ? column.statuses[0] : undefined} aria-label={`${column.title}, ${mine.length} görev`}>
            <h2>{column.title} <span className="amount">{mine.length}</span></h2>
            {mine.length === 0 ? <p className="hint">{column.empty}</p> : (
              <ul>{mine.slice(0, limit).map((task) => <BoardCard key={task.id} task={task} showStatus={column.statuses.length > 1} />)}</ul>
            )}
            {mine.length > limit && <><p className="hint">{mine.length - limit} eski görev daha var.</p>
              <Button onClick={() => setLimits({ ...limits, [column.title]: limit + columnLimit })}>Daha fazla göster</Button></>}
          </section>
        );
      })}
    </div>
  );
}

export function Tasks() {
  const { project, agentName, agents } = useOffice();
  const tasks = useData<TaskListItem[]>(projectPath(project.id, "/tasks"));
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [agent, setAgent] = useState("");
  const term = query.trim().toLocaleLowerCase("tr");
  const visible = (tasks.data ?? []).filter((task) => (!agent || task.agentId === agent) &&
    (!term || (task.request + " " + agentName(task.agentId)).toLocaleLowerCase("tr").includes(term)));
  return (
    <>
      <Heading>Görevler</Heading>
      <div className="board-controls">
        <input type="search" placeholder="Başlık veya ajan ara…" aria-label="Görev ara" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Ajana göre süz" value={agent} onChange={(e) => setAgent(e.target.value)}>
          <option value="">Tüm ajanlar</option>
          {agents.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select aria-label="Duruma göre süz" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">Tüm durumlar</option>
          {columns.map((item) => <option key={item.title}>{item.title}</option>)}
        </select>
        <Button disabled={!query && !filter && !agent} onClick={() => { setQuery(""); setAgent(""); setFilter(""); }}>Temizle</Button>
      </div>
      <Loading source={tasks}>{() => <Board items={visible} filter={filter} />}</Loading>
    </>
  );
}

export interface Work {
  request: string;
  // Boşsa işi Genel Müdür planlar.
  agentId: string;
  priority: 1 | 2 | 3;
  review: boolean;
  scenario: string;
}
export const emptyWork = (agentId = ""): Work => ({ request: "", agentId, priority: 2, review: false, scenario: "basarili" });

// Yeni görev ve zamanlanmış iş aynı alanları kullanır.
export function WorkFields<T extends Work>({ value, onChange }: { value: T; onChange(value: T): void }) {
  const { session, agents } = useOffice();
  const { request, priority, review, scenario } = value;
  // Genel Müdür’e verilen iş planlanıp dağıtılır, bu yüzden listede tek seçenek olarak durur.
  const agentId = value.agentId === managerId ? "" : value.agentId;
  const set = (changes: Partial<Work>) => onChange({ ...value, ...changes });
  return (
    <>
      <Field label="Ne yapılmasını istiyorsun?">
        {(props) => <textarea {...props} required maxLength={8_000} rows={5} value={request} onChange={(event) => set({ request: event.target.value })} />}
      </Field>
      <Field label="Kime verilsin?" hint={agentId ? "Görev planlama yapılmadan bu ajana gider." : "Genel Müdür işi planlar ve uygun uzmanlara dağıtır. Küçük işi tek uzmana verebilir."}>
        {(props) => (
          <select {...props} value={agentId} onChange={(event) => set({ agentId: event.target.value })}>
            <option value="">Genel Müdür planlasın ve dağıtsın</option>
            {agents.filter((agent) => agent.status === "active" && agent.id !== managerId).map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
          </select>
        )}
      </Field>
      <Field label="Öncelik">
        {(props) => (
          <select {...props} value={priority} onChange={(event) => set({ priority: Number(event.target.value) as Work["priority"] })}>
            {([1, 2, 3] as const).map((level) => <option key={level} value={level}>{priorityLabels[level]}</option>)}
          </select>
        )}
      </Field>
      {session.mode === "demo" && (
        <Field label="Demo senaryosu" hint="Demo gerçek model kullanmaz. Hangi durumun canlandırılacağını seçersin.">
          {(props) => (
            <select {...props} value={scenario} onChange={(event) => set({ scenario: event.target.value })}>
              {Object.entries(scenarioLabels).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
            </select>
          )}
        </Field>
      )}
      {agentId && <Check checked={review} onChange={(on) => set({ review: on })}>Başka bir ajan sonucu kontrol etsin</Check>}
    </>
  );
}

export function NewTask({ agentId: chosen, onClose }: { agentId?: string; onClose(): void }) {
  const { session, project } = useOffice();
  const [work, setWork] = useState(() => emptyWork(chosen));
  // Aynı form iki kez gönderilirse tek görev oluşur.
  const [requestKey] = useState(() => crypto.randomUUID());
  const action = useAction();

  const submit = () => void action.run(async () => {
    const { request, agentId, priority, review, scenario } = work;
    const task = await api<TaskDetail>("POST", projectPath(project.id, "/tasks"), {
      request, priority, requestKey, ...(agentId && { agentId, review }), ...(session.mode === "demo" && { scenario }),
    });
    onClose();
    location.hash = linkTo(project.id, "gorevler", task.id);
  }, "Görev oluşturuldu.");

  return (
    <Dialog title="Yeni görev" onClose={onClose}>
      <Form onSubmit={submit}>
        <WorkFields value={work} onChange={setWork} />
        <Problem text={action.error} />
        <div className="actions"><Button type="submit" tone="primary" disabled={action.busy}>Görevi ver</Button></div>
      </Form>
    </Dialog>
  );
}

function Answer({ task, question }: { task: TaskDetail; question: string | null }) {
  const [answer, setAnswer] = useState("");
  const action = useAction();
  return (
    <Form className="notice" onSubmit={() => void action.run(() => api("POST", projectPath(task.projectId, `/tasks/${task.id}/answer`), { answer }), "Yanıt gönderildi.")}>
      <h2>Genel Müdür soruyor</h2>
      <p>{question}</p>
      <Field label="Yanıtın">{(props) => <textarea onKeyDown={sendOnEnter} title="Enter ile gönder, Shift + Enter ile yeni satıra geç" {...props} required maxLength={4_000} rows={3} value={answer} onChange={(event) => setAnswer(event.target.value)} />}</Field>
      <Problem text={action.error} />
      <Button type="submit" tone="primary" disabled={action.busy || !answer.trim()}>Yanıtla</Button>
    </Form>
  );
}

const resumeHelp: Partial<Record<WorkStatus, string>> = {
  waiting_quota: "Sağlayıcı kotasının dolduğunu bildirdi. İş başka sağlayıcıya geçmez, kota açılınca sürer.",
  waiting_connection: "Hesabı Kullanım ve hesap ekranında teyit edince iş kendiliğinden başlar.",
  interrupted: "Çalışma yarıda kesildi. Kabul edilmiş çıktılar korunur, yarım kalan adım baştan çalışır.",
  failed: "Bir adım tamamlanamadı. Devam edersen o adıma bir deneme hakkı daha verilir.",
  waiting_user: "İş, nedeni aşağıda yazan bir engel yüzünden durdu. Engeli kaldırınca devam ettir.",
};

function Resume({ task }: { task: TaskDetail }) {
  const { session, project } = useOffice();
  const [quotaChecked, setQuotaChecked] = useState(false);
  const action = useAction();
  const quota = task.status === "waiting_quota";
  // Zamanı gelen iş gerçek modda kullanıcının başlatmasını bekler.
  const scheduled = task.origin === "schedule" && task.status === "waiting_connection";
  const asked = task.status === "waiting_user" && task.calls.some((call) => call.status === "pending");
  const reasons = task.steps.filter((step) => step.status === task.status && step.detail);
  return (
    <section className="notice">
      <h2>{scheduled ? "Zamanı geldi, başlatmanı bekliyor" : task.status === "failed" ? "Görev tamamlanamadı" : statusLabels[task.status]}</h2>
      <p>{scheduled ? "Başlatınca hesap teyidi ve kota kuralları her görevdeki gibi uygulanır." : asked ? "Bir ajan bağlı aracı kullanmak istiyor. İzin verirsen veya reddedersen iş kendiliğinden sürer." : resumeHelp[task.status]}</p>
      {reasons.map((step) => <p key={step.id}><strong>{step.role}:</strong> {step.detail}</p>)}
      {quota && <Check checked={quotaChecked} onChange={setQuotaChecked}>{session.mode === "demo" ? "Kotanın açıldığını varsay (demo)" : "Resmî kullanım ekranında kotanın açıldığını gördüm"}</Check>}
      <Problem text={action.error} />
      <div className="actions">
        {asked && <a className="button" href={linkTo(project.id, "onaylar")}>Onaylar ekranında karar ver</a>}
        {task.status === "waiting_connection" && session.mode === "gercek" && !scheduled
          ? <a className="button" href={linkTo(project.id, "kullanim")}>Hesabı teyit et</a>
          : (
            <Button tone={asked ? "plain" : "primary"} disabled={action.busy || (quota && !quotaChecked)} onClick={() => void action.run(
              () => api("POST", projectPath(task.projectId, `/tasks/${task.id}/resume`), { quotaChecked }), "Görev yeniden sıraya alındı.",
            )}>{scheduled ? "Görevi başlat" : task.status === "failed" ? "Yeniden dene" : asked ? "İzni yeniden iste" : "Devam ettir"}</Button>
          )}
      </div>
    </section>
  );
}

// Adımları bağımlılık derinliğine göre sütunlara dizer. Bağımlılık metinle de yazılır.
function StepGraph({ steps }: { steps: StepView[] }) {
  const { agentName } = useOffice();
  const depth = new Map<string, number>();
  const find = (step: StepView): number => {
    const known = depth.get(step.key);
    if (known !== undefined) return known;
    const parents = steps.filter((item) => step.dependsOn.includes(item.key));
    const value = step.kind === "plan" ? 0 : Math.max(steps.some((item) => item.kind === "plan") ? 0 : -1, ...parents.map(find)) + 1;
    depth.set(step.key, value);
    return value;
  };
  steps.forEach(find);
  const levels = [...new Set(depth.values())].sort((a, b) => a - b);
  return (
    <ol className="graph">
      {levels.map((level) => (
        <li key={level} data-live={steps.some((step) => depth.get(step.key) === level + 1 && (step.status === "running" || step.status === "reviewing"))}>
          <ul>
            {steps.filter((step) => depth.get(step.key) === level).map((step) => (
              <li key={step.id} className="step" data-status={step.status}>
                <Avatar id={step.agentId} />
                <strong>{step.role}</strong>
                <span>{step.goal}</span>
                {step.dependsOn.length > 0 && (
                  <span className="hint">Önce: {step.dependsOn.map((key) => steps.find((item) => item.key === key)?.role ?? key).join(", ")}</span>
                )}
                {step.reviewerId && <span className="hint">Kontrol eden: {agentName(step.reviewerId)}</span>}
                <Status value={step.status} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

const eventLabels: Record<string, string> = { started: "Başladı", finished: "Bitti", message: "İleti", closure: "Kapanış", revision: "Revizyon" };
const isStatus = (value: string): value is WorkStatus => Object.hasOwn(statusLabels, value);

function describe(line: LogLine): string {
  if (line.type === "task" && isStatus(line.text)) return `Görev: ${statusLabels[line.text]}`;
  if (isStatus(line.type)) return line.text.endsWith(`adımı: ${line.type}`) ? statusLabels[line.type] : `${statusLabels[line.type]}. ${line.text}`;
  return eventLabels[line.type] ? `${eventLabels[line.type]}: ${line.text}` : line.text;
}

export function TaskPage({ id }: { id: string }) {
  const { project } = useOffice();
  const path = projectPath(project.id, `/tasks/${encodeURIComponent(id)}`);
  const task = useData<TaskDetail>(path);
  const files = useData<StoredFile[]>(projectPath(project.id, "/files"));
  const [asking, setAsking] = useState(false);
  const action = useAction();

  return (
    <>
      <p className="back"><a href={linkTo(project.id, "gorevler")}>Bütün görevler</a></p>
      <Heading>{task.data ? firstLine(task.data.request, 70) : "Görev"}</Heading>
      <Loading source={task}>
        {(item) => {
          const question = item.steps.find((step) => step.needsAnswer);
          const mine = files.data?.filter((file) => file.taskId === item.id) ?? [];
          const { usage } = item.report;
          return (
            <>
              <p className="summary">
                <Status value={item.status} />
                <span>{priorityLabels[item.priority]} öncelik</span>
                <span>Oluşturuldu: {formatTime(item.createdAt)}</span>
                {finished.includes(item.status) && <Button disabled={action.busy} onClick={() => void action.run(async () => {
                  await api("POST", path + "/delete-request");
                  location.hash = linkTo(project.id, "onaylar");
                }, "Silme isteği açıldı.")}>Görevi sil…</Button>}
                {!finished.includes(item.status) && <Button onClick={() => setAsking(true)}>Görevi iptal et</Button>}
              </p>
              {question ? <Answer task={item} question={question.detail} /> : (attention.includes(item.status) || item.status === "failed") && <Resume task={item} />}

              {item.kind === "task" && <Workbench task={item} pictures={mine.filter(isPicture)} />}
              <section>
                <h2>İstek</h2>
                <p className="text">{item.request}</p>
                {item.clarification && <p className="text">{item.clarification}</p>}
              </section>
              <section>
                <h2>Adımlar</h2>
                <StepGraph steps={item.steps} />
              </section>
              <section>
                <h2>Sonuç</h2>
                {item.report.results.filter((result) => result.output).map((result) => (
                  <article key={result.step} className="output">
                    <h3>{result.role}</h3>
                    <Prose text={result.output!} />
                    <p className="hint">{result.verification}</p>
                  </article>
                ))}
                {!item.report.results.some((result) => result.output) && <p className="hint">Kabul edilmiş çıktı henüz yok.</p>}
                <Pictures files={mine.filter(isPicture)} projectId={project.id} />
                <Downloads files={mine} projectId={project.id} />
              </section>
              {item.status === "completed" && <a className="button" href={projectPath(project.id, "/delivery.zip")} download>Proje teslimini indir (ZIP)</a>}
              {item.status === "completed" && <TaskSends task={item} />}
              <ToolCalls calls={item.calls} />
              <div className="split">
                <section>
                  <h2 id="canli-kayit">Canlı kayıt</h2>
                  <ol className="log" tabIndex={0} aria-labelledby="canli-kayit">
                    {item.events.map((line) => <li key={line.id}><time>{formatClock(line.createdAt)}</time> <span>{line.step && <b>{line.step}</b>} {describe(line)}</span></li>)}
                  </ol>
                </section>
                <section>
                  <h2>Kullanım</h2>
                  <dl>
                    <dt>Çalışma süresi</dt><dd>{formatDuration(item.activeMs)}</dd>
                    <dt>Deneme sayısı</dt><dd>{item.runs.length}</dd>
                    <dt>Giriş token</dt><dd>{formatNumber(usage.inputTokens)}</dd>
                    <dt>Çıkış token</dt><dd>{formatNumber(usage.outputTokens)}</dd>
                  </dl>
                </section>
              </div>
              {asking && (
                <Dialog title="Görev iptal edilsin mi?" onClose={() => setAsking(false)}>
                  <p>Çalışan adım durdurulur ve görev yeniden başlatılamaz. Kabul edilmiş çıktılar kayıtta kalır.</p>
                  <Problem text={action.error} />
                  <div className="actions">
                    <Button tone="danger" disabled={action.busy} onClick={() => void action.run(async () => {
                      await api("POST", `${path}/cancel`);
                      setAsking(false);
                    }, "Görev iptal edildi.")}>Görevi iptal et</Button>
                    <Button onClick={() => setAsking(false)}>Vazgeç</Button>
                  </div>
                </Dialog>
              )}
            </>
          );
        }}
      </Loading>
    </>
  );
}
