import { useState } from "react";
import type { Rule } from "../../server/schedule/rule.ts";
import type { ScheduleStatus, ScheduleView } from "../../server/schedule/scheduler.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { firstLine, formatTime, scheduleRunLabels, statusLabels, type WorkStatus } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { linkTo } from "../route.ts";
import { Button, Check, Dialog, Field, Form, Heading, Loading, Problem } from "../ui.tsx";
import { emptyWork, WorkFields } from "./tasks.tsx";

const dayNames = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones = [...new Set([localZone, ...Intl.supportedValuesOf("timeZone")])];
const repeats = { once: "Bir kez", daily: "Her gün", weekdays: "Hafta içi her gün", weekly: "Seçtiğim günler", monthly: "Her ay" } as const;
type Repeat = keyof typeof repeats;

function repeatOf(rule: Rule): Repeat {
  if (rule.type !== "weekly") return rule.type;
  if (rule.days.length === 7) return "daily";
  return rule.days.join() === "1,2,3,4,5" ? "weekdays" : "weekly";
}

function describeRule(rule: Rule): string {
  if (rule.type === "once") return `${rule.date.split("-").reverse().join(".")} ${rule.time}`;
  if (rule.type === "monthly") return `Her ayın ${rule.day}. günü ${rule.time}`;
  const repeat = repeatOf(rule);
  return `${repeat === "weekly" ? rule.days.map((day) => dayNames[day - 1]).join(", ") : repeats[repeat]} ${rule.time}`;
}

function tomorrow(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function ScheduleForm({ schedule, onClose }: { schedule: ScheduleView | null; onClose(): void }) {
  const { session, project } = useOffice();
  const rule = schedule?.rule;
  const [work, setWork] = useState(schedule ? { ...schedule, agentId: schedule.agentId ?? "", scenario: schedule.scenario ?? "basarili" } : emptyWork());
  const [repeat, setRepeat] = useState<Repeat>(rule ? repeatOf(rule) : "daily");
  const [time, setTime] = useState(rule?.time ?? "09:00");
  const [date, setDate] = useState(rule?.type === "once" ? rule.date : tomorrow());
  const [days, setDays] = useState(rule?.type === "weekly" ? rule.days : [1]);
  const [day, setDay] = useState(rule?.type === "monthly" ? rule.day : 1);
  const [zone, setZone] = useState(schedule?.zone ?? localZone);
  const [catchUp, setCatchUp] = useState(schedule?.catchUp ?? true);
  const action = useAction();

  const chosen = (): Rule => {
    if (repeat === "once") return { type: "once", date, time };
    if (repeat === "monthly") return { type: "monthly", day, time };
    return { type: "weekly", days: repeat === "daily" ? [1, 2, 3, 4, 5, 6, 7] : repeat === "weekdays" ? [1, 2, 3, 4, 5] : days, time };
  };
  const save = () => void action.run(async () => {
    const path = projectPath(project.id, "/schedules");
    await api(schedule ? "PATCH" : "POST", schedule ? `${path}/${schedule.id}` : path, {
      request: work.request, agentId: work.agentId || null, priority: work.priority, review: work.review,
      scenario: session.mode === "demo" ? work.scenario : null, rule: chosen(), zone, catchUp,
    });
    onClose();
  }, "Zamanlama kaydedildi.");

  return (
    <Dialog title={schedule ? "Zamanlamayı düzenle" : "Yeni zamanlama"} onClose={onClose}>
      <Form onSubmit={save}>
        <WorkFields value={work} onChange={setWork} />
        <Field label="Ne sıklıkla?">
          {(props) => (
            <select {...props} value={repeat} onChange={(event) => setRepeat(event.target.value as Repeat)}>
              {Object.entries(repeats).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          )}
        </Field>
        {repeat === "once" && <Field label="Tarih">{(props) => <input {...props} type="date" required value={date} onChange={(event) => setDate(event.target.value)} />}</Field>}
        {repeat === "weekly" && (
          <fieldset>
            <legend>Günler</legend>
            {dayNames.map((name, index) => (
              <Check key={name} checked={days.includes(index + 1)}
                onChange={(on) => setDays(on ? [...days, index + 1].sort() : days.filter((item) => item !== index + 1))}>{name}</Check>
            ))}
          </fieldset>
        )}
        {repeat === "monthly" && (
          <Field label="Ayın günü" hint="Ayda bu gün yoksa ayın son günü kullanılır.">
            {(props) => <input {...props} type="number" required min={1} max={31} value={day} onChange={(event) => setDay(Number(event.target.value))} />}
          </Field>
        )}
        <Field label="Saat">{(props) => <input {...props} type="time" required value={time} onChange={(event) => setTime(event.target.value)} />}</Field>
        <Field label="Saat dilimi">
          {(props) => <select {...props} value={zone} onChange={(event) => setZone(event.target.value)}>{zones.map((name) => <option key={name} value={name}>{name}</option>)}</select>}
        </Field>
        <Check checked={catchUp} onChange={setCatchUp}>Kaçırılırsa sonuncusunu bir kez telafi et</Check>
        <Problem text={action.error} />
        <Button type="submit" tone="primary" disabled={action.busy}>Kaydet</Button>
      </Form>
    </Dialog>
  );
}

function Row({ item, onEdit }: { item: ScheduleView; onEdit(): void }) {
  const { project, agentName } = useOffice();
  const action = useAction();
  const name = firstLine(item.request, 70);
  const setStatus = (status: ScheduleStatus, done: string) =>
    void action.run(() => api("PUT", projectPath(project.id, `/schedules/${item.id}/status`), { status }), done);
  const state = item.status === "archived" ? "Arşivde" : item.status === "paused" ? "Duraklatıldı" : item.nextAt === null ? "Tamamlandı" : `Sıradaki: ${formatTime(item.nextAt)}`;
  return (
    <li>
      <div>
        <h2>{name}</h2>
        <p>{describeRule(item.rule)}{item.zone !== localZone && ` (${item.zone} saatiyle)`} · {item.agentId ? agentName(item.agentId) : "Genel Müdür planlar"}</p>
        <p className="hint">{state}{!item.catchUp && ". Kaçırılırsa telafi edilmez"}</p>
        {item.runs.length > 0 && (
          <details>
            <summary>Son çalışmalar</summary>
            <ul className="history">
              {item.runs.map((run) => (
                <li key={run.plannedAt}>
                  <time>{formatTime(run.plannedAt)}</time>{" "}
                  <span>
                    {scheduleRunLabels[run.status]}{run.detail && `. ${run.detail}`}
                    {run.taskId && <> · <a href={linkTo(project.id, "gorevler", run.taskId)} aria-label={`${statusLabels[run.taskStatus as WorkStatus]}: ${name}, ${formatTime(run.plannedAt)}`}>{statusLabels[run.taskStatus as WorkStatus]}</a></>}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <Problem text={action.error} />
      </div>
      <span className="actions">
        {item.status !== "archived" && <Button aria-label={`Düzenle: ${name}`} onClick={onEdit}>Düzenle</Button>}
        {item.status === "active" && item.nextAt !== null && <Button aria-label={`Duraklat: ${name}`} disabled={action.busy} onClick={() => setStatus("paused", "Zamanlama duraklatıldı.")}>Duraklat</Button>}
        {item.status === "paused" && <Button aria-label={`Sürdür: ${name}`} disabled={action.busy} onClick={() => setStatus("active", "Zamanlama sürüyor.")}>Sürdür</Button>}
        {item.status === "archived"
          ? <Button aria-label={`Geri al: ${name}`} disabled={action.busy} onClick={() => setStatus("active", "Zamanlama geri alındı.")}>Geri al</Button>
          : <Button aria-label={`Arşivle: ${name}`} disabled={action.busy} onClick={() => setStatus("archived", "Zamanlama arşivlendi.")}>Arşivle</Button>}
      </span>
    </li>
  );
}

export function Schedules() {
  const { session, project } = useOffice();
  const schedules = useData<ScheduleView[]>(projectPath(project.id, "/schedules"));
  const [editing, setEditing] = useState<ScheduleView | "new" | null>(null);
  return (
    <>
      <Heading actions={project.status === "active" && <Button tone="primary" onClick={() => setEditing("new")}>Yeni zamanlama</Button>}>Zamanlama</Heading>
      <p className="lead">
        {session.mode === "demo"
          ? "Zamanı gelen iş demo verisiyle kendiliğinden çalışır. "
          : "Zamanı gelen iş sıraya kaydedilir ve sana bildirilir. Ek ücret riskine karşı kendiliğinden başlamaz, görevi açıp başlatırsın. "}
        AI Office açık olmalıdır. Önceki çalışma sonuçlanmadan aynı işin yenisi eklenmez.
      </p>
      <Loading source={schedules}>
        {(items) => items.length === 0
          ? <p className="hint">Bu projede zamanlanmış iş yok.</p>
          : <ul className="rows">{items.map((item) => <Row key={item.id} item={item} onEdit={() => setEditing(item)} />)}</ul>}
      </Loading>
      {editing && <ScheduleForm schedule={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
