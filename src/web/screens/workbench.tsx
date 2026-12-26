import { sendOnEnter } from "../ui.tsx";
import { useEffect, useState } from "react";
import type { StoredFile } from "../../server/projects/files.ts";
import type { RunView, StepView, TaskDetail } from "../../server/tasks/report.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { firstLine, formatDuration, providerLabels } from "../labels.ts";
import { useAction } from "../live.tsx";
import { linkTo } from "../route.ts";
import { Avatar } from "../staff.tsx";
import { Button, Field, Form, Problem, Status } from "../ui.tsx";
import { Studio } from "./studio.tsx";

function Elapsed({ run }: { run: RunView }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span>{formatDuration(Math.max(0, now - Date.parse(run.startedAt)))}</span>;
}

interface Draft { runId: string | null; text: string | null }

// Yalnızca açık adımı izle. Taslak her değiştiğinde bütün paneli yenileme.
function useDraft(path: string, runId?: string) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!runId) return;
    const controller = new AbortController();
    let timer: number;
    const poll = async () => {
      try {
        if (!document.hidden) {
          const next = await api<Draft>("GET", path, undefined, controller.signal);
          if (controller.signal.aborted || next.runId !== runId) return;
          setDraft((old) => old?.runId === runId && old.text === next.text ? old : next);
          setError(null);
        }
      } catch {
        if (controller.signal.aborted) return;
        setError("Taslak bağlantısı kesildi. Yeniden deneniyor.");
      }
      timer = window.setTimeout(poll, 700);
    };
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [path, runId]);
  return { text: draft?.runId === runId ? draft?.text : null, error: runId ? error : null };
}

type Picture = Pick<StoredFile, "id" | "name">;

function StepWork({ task, step, pin, pictures }: { task: TaskDetail; step: StepView; pin: () => void; pictures: Picture[] }) {
  const { project, agentName, session } = useOffice();
  const path = projectPath(project.id, "/tasks/" + task.id);
  const run = task.runs.filter((item) => item.stepId === step.id).at(-1);
  const live = run?.status === "running";
  const draft = useDraft(path + "/draft/" + step.id, live && step.kind === "work" ? run.id : undefined);
  const [edited, setEdited] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const action = useAction();
  const source = (live ? draft.text : step.output) ?? "";
  const text = edited ?? source;
  const revision = task.events.findLast((event) => event.step === step.key && event.type === "revision");
  const runner = live ? run.agentId : step.agentId;
  const canRevise = run && step.kind === "work" && project.status === "active" && task.status !== "cancelled" && (live || (step.status === "completed" && !!step.output));
  const submit = () => void action.run(async () => {
    if (!canRevise || !note.trim()) return;
    const result = await api<{ id: string }>("POST", path + "/revise", {
      mode: live ? "live" : "copy", stepId: step.id, runId: run.id, note, requestKey: key, ...(edited !== null && { edited }),
    });
    setKey(crypto.randomUUID());
    setEdited(null);
    setNote("");
    if (result.id !== task.id) location.hash = linkTo(project.id, "gorevler", result.id);
  }, "Revizyon sıraya alındı.");

  return (
    <>
      <div className="work-run">
        <Avatar id={runner} tone={step.status} />
        <strong>{agentName(runner)}</strong>
        <Status value={step.status} />
        {run && <span className="hint">{run.adapter === "demo" ? "Demo" : providerLabels[run.provider]}</span>}
        {live && <Elapsed key={run.id} run={run} />}
      </div>
      <p className="text work-goal">{revision ? "Revizyon · " + firstLine(revision.text, 180)
        : task.assignment === "direct" ? firstLine(task.request, 180) : step.goal}</p>
      {live && <p className="hint">{step.status === "reviewing" ? "Kalite kontrolü sürüyor." : step.kind === "plan"
        ? "Genel Müdür görev dağılımını hazırlıyor." : draft.text ? "Taslak güncelleniyor. Henüz kabul edilmedi." : "İlk çıktı bekleniyor. Bazı istemciler yalnızca bitmiş yanıtı iletir."}</p>}
      <Problem text={draft.error} />
      {step.kind === "work" && (source || edited !== null) && (
        <>
          <div className="actions work-tools">
            <strong>{edited !== null ? "Yerel düzenleme" : step.output ? "Sonuç önizlemesi" : "Taslak önizlemesi"}</strong>
            {edited === null
              ? <Button onClick={() => { pin(); setEdited(source); }}>Kaynağı düzenle</Button>
              : <Button onClick={() => setEdited(null)}>Değişiklikleri geri al</Button>}
          </div>
          <Studio pictures={pictures.map((file) => ({ name: file.name, url: projectPath(project.id, "/files/" + file.id) }))} text={text} editing={edited!==null} busy={action.busy}
            edit={s=>{pin();setEdited(s);}} annotate={s=>{pin();setNote(prev=>(prev?prev+"\n":"")+s);}}/>
        </>
      )}
      {canRevise && (
        <Form className="revise" onSubmit={submit}>
          <Field label={step.role + " için revizyon"} hint={(live
            ? "Bu deneme durur. Aynı adım yeni talimatla yeniden başlar."
            : "Asıl teslim korunur. Revizyon aynı ajanla yeni bir görev açar.") +
            (edited !== null ? " Düzenlediğin metin de gönderilir." : "") +
            (session.mode === "gercek" ? " Yeni deneme abonelik kotası kullanır." : " Demo örnek çıktı üretir.")}>
            {(props) => <textarea onKeyDown={sendOnEnter} title="Enter ile gönder, Shift + Enter ile yeni satıra geç" {...props} rows={2} maxLength={4000} required disabled={action.busy}
              value={note} onChange={(e) => { pin(); setNote(e.target.value); }} placeholder="Neyi değiştirmesini istiyorsun?" />}
          </Field>
          <Button type="submit" tone="primary" disabled={!note.trim() || action.busy || (edited !== null && !edited.trim())}>
            {live ? "Durdur ve revize et" : "Revizyon görevi aç"}
          </Button>
          <Problem text={action.error} />
        </Form>
      )}
    </>
  );
}

export function Workbench({ task, pictures }: { task: TaskDetail; pictures: Picture[] }) {
  const [choice, setChoice] = useState("");
  const steps = task.steps.filter((step) => step.kind === "work" || step.status === "running");
  const step = steps.find((item) => item.id === choice)
    ?? steps.find((item) => item.status === "running" || item.status === "reviewing")
    ?? steps.find((item) => item.agentId === "frontend-developer" && item.output) ?? steps.at(-1);
  if (!step) return null;
  return (
    <section className="workbench" aria-label="Çalışma ekranı">
      <div className="actions">
        <h2>{task.runs.some((item) => item.status === "running") ? "Canlı çalışma" : "Çalışma ekranı"}</h2>
        {steps.length > 1 && <select aria-label="İzlenecek adım" value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="">Çalışan ajanı izle</option>
          {steps.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.role}</option>)}
        </select>}
      </div>
      <StepWork pictures={pictures} task={task} key={step.id} step={step} pin={() => setChoice(step.id)} />
    </section>
  );
}
