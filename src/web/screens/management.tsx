import { useState } from "react";
import type { TaskListItem } from "../../server/tasks/report.ts";
import type { Snapshot } from "../../server/projects/studio.ts";
import type { Approval } from "../../server/approvals/approvals.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { attention, finished, formatTime, formatDuration, providerLabels } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { linkTo } from "../route.ts";
import { Button, Dialog, Field, Heading, Loading, Problem } from "../ui.tsx";
import { Compare } from "./tools.tsx";
import { download, archive } from "./exports.ts";
import { TaskCard } from "./tasks.tsx";

interface Insights {
  performance: { agent: string; department: string; status: string; total: number }[];
  usage: { provider: "claude" | "codex"; calls: number; tokens: number | null; known: number; ms: number | null }[];
  versions: number;
  rounds: number;
}

export function milestones(tasks: TaskListItem[], info: Insights) {
  const done = tasks.filter((t) => t.status === "completed").length;
  const points = done * 10 + info.rounds * 5 + info.versions * 3;
  return {
    points,
    level: 1 + Math.floor(points / 100),
    badges: [
      { title: "İlk teslim", value: done, target: 1 },
      { title: "Takım ruhu", value: info.rounds, target: 3 },
      { title: "Düzenli arşiv", value: info.versions, target: 5 },
      { title: "Teslim serisi", value: done, target: 25 },
    ],
  };
}

export function WorldProgress({ tasks }: { tasks: TaskListItem[] }) {
  const { project } = useOffice();
  const info = useData<Insights>(projectPath(project.id, "/insights")).data;
  if (!info) return null;
  const stats = milestones(tasks, info);
  return (
    <details className="lab milestones">
      <summary>
        ✦ Ofis seviyesi {stats.level} · {stats.points} puan · {stats.badges.filter((b) => b.value >= b.target).length}/4
        rozet
      </summary>
      <p>
        Her tamamlanan görev 10, biten toplantı turu 5, kayıtlı sürüm 3 puan kazandırır. Puanlar proje kayıtlarından
        hesaplanır.
      </p>
      <div className="metrics">
        {stats.badges.map((b) => (
          <div key={b.title}>
            {b.value >= b.target ? "★" : "☆"} {b.title}
            <strong>
              {Math.min(b.value, b.target)}/{b.target}
            </strong>
          </div>
        ))}
      </div>
    </details>
  );
}
export function Director() {
  const { project, departments, agentName, desks, openTask } = useOffice();
  const tasks = useData<TaskListItem[]>(projectPath(project.id, "/tasks"));
  const insight = useData<Insights>(projectPath(project.id, "/insights"));
  const approvals = useData<Approval[]>("/api/approvals");
  const [days, period] = useState(7);
  const [group, choose] = useState("");
  const data = insight.data;
  const perf = (data?.performance ?? []).filter((p) => !group || group === p.department);
  const staff = [...new Set(perf.map((p) => p.agent))]
    .map((id) => {
      const sum = (state: string) =>
        perf.filter((p) => p.agent === id && p.status === state).reduce((n, p) => n + p.total, 0);
      return {
        id,
        ok: sum("completed"),
        fail: sum("failed"),
        open: perf
          .filter((p) => !["completed", "failed", "cancelled", "blocked"].includes(p.status) && p.agent === id)
          .reduce((n, p) => n + p.total, 0),
      };
    })
    .sort((a, b) => b.open - a.open || b.ok - a.ok);
  return (
    <>
      <Heading
        actions={
          <>
            <a className="button" href={linkTo(project.id, "toplantilar")}>
              Toplantılar
            </a>
            <Button tone="primary" onClick={() => openTask()}>
              Görev ver
            </Button>
          </>
        }
      >
        CEO paneli
      </Heading>
      <Problem text={insight.error ?? approvals.error} />
      <Loading source={tasks}>
        {(items) => {
          const pending = items.filter((t) => attention.includes(t.status) || t.status === "failed");
          const open = items.filter((t) => !finished.includes(t.status));
          const complete = items.filter((t) => t.status === "completed");
          const failed = items.filter((t) => t.status === "failed");
          const rate =
            complete.length + failed.length
              ? "%" + Math.round((100 * complete.length) / (complete.length + failed.length))
              : "—";
          const trend = Array.from({ length: days }, (_, i) => {
            const d = new Date();
            d.setDate(d.getDate() - days + i + 1);
            d.setHours(0, 0, 0, 0);
            const end = new Date(d);
            end.setDate(end.getDate() + 1);
            const inDay = (stamp: string | null) => !!stamp && Date.parse(stamp) >= +d && Date.parse(stamp) < +end;
            return {
              day: d.toLocaleDateString("tr-TR", { day: "numeric", month: "short" }),
              started: items.filter((t) => inDay(t.createdAt)).length,
              done: complete.filter((t) => inDay(t.finishedAt)).length,
            };
          });
          const peak = Math.max(1, ...trend.flatMap((d) => [d.started, d.done]));
          const report = [
            project.name + " · Yönetim raporu",
            new Date().toLocaleString("tr-TR"),
            "Teslim " + complete.length + " · Başarı " + rate + " · Açık " + open.length,
            ...trend.map((d) => d.day + " · Açılan " + d.started + " · Teslim " + d.done),
            "İlgilenilecek işler",
            ...pending.map((t) => t.request + " · " + (t.detail ?? t.status)),
            "Uzmanlar",
            ...staff.map((a) => agentName(a.id) + " · " + a.ok + " teslim · " + a.open + " açık · " + a.fail + " hata"),
          ].join("\n");
          return (
            <>
              <p>
                {project.name} · {desks.filter((d) => d.activity?.projectId === project.id).length} çalışan ajan ·{" "}
                {data?.rounds ?? 0} tamamlanan toplantı turu
              </p>
              <div className="metrics">
                <div>
                  Açık görev<strong>{open.length}</strong>
                </div>
                <div>
                  Teslim<strong>{complete.length}</strong>
                </div>
                <div>
                  Başarı<strong>{rate}</strong>
                </div>
                <div>
                  Başarısız<strong>{failed.length}</strong>
                </div>
                <div>
                  Sürüm<strong>{data?.versions ?? 0}</strong>
                </div>
              </div>
              <p className="hint">
                Başarı oranında tamamlanan ve başarısız görevler sayılır. Toplantı turları görevlere dahildir.
              </p>
              <div className="split">
                <section className="lab">
                  <h2>Görev eğilimi</h2>
                  <div className="actions">
                    {[7, 14, 30].map((v) => (
                      <Button key={v} aria-pressed={days === v} onClick={() => period(v)}>
                        Son {v} gün
                      </Button>
                    ))}
                  </div>
                  <p>
                    Yeni görev {trend.reduce((s, t) => s + t.started, 0)} · Teslim{" "}
                    {trend.reduce((s, t) => s + t.done, 0)}
                  </p>
                  <div className="trend">
                    {trend.map((t) => (
                      <div key={t.day} title={t.day + " · " + t.started + " yeni / " + t.done + " teslim"}>
                        <i style={{ height: (100 * t.started) / peak + "%" }} />
                        <i style={{ height: (100 * t.done) / peak + "%" }} />
                      </div>
                    ))}
                  </div>
                  <div className="actions">
                    <small>{trend[0].day}</small>
                    <small>Mor · Yeni / Yeşil · Teslim</small>
                    <small>Bugün</small>
                  </div>
                  <Button onClick={() => download("yonetim-raporu.txt", report)}>Raporu indir</Button>
                </section>
                <section className="lab">
                  <h2>Karar bekleyenler ve hatalar</h2>
                  <a href={linkTo(project.id, "onaylar")}>
                    Onay merkezi · {approvals.data?.filter((a) => a.status === "pending").length ?? 0} ofis genelinde
                  </a>
                  {!pending.length && <p>Bu projede bekleyen karar veya hata yok.</p>}
                  <div className="decision-stack">
                    {pending.map((t) => (
                      <TaskCard key={t.id} task={t} />
                    ))}
                  </div>
                  <a href={linkTo(project.id, "gorevler")}>Görev panosuna git</a>
                </section>
              </div>
              <section className="lab">
                <h2>İş dağılımı</h2>
                <Field label="Departman">
                  {(p) => (
                    <select {...p} value={group} onChange={(e) => choose(e.target.value)}>
                      <option value="">Tüm departmanlar</option>
                      {departments.map((d) => (
                        <option value={d.id} key={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <p className="hint">
                  Görev adımlarına göre sıralanır. Ajan adına tıklayarak gelişim profiline ulaşabilirsiniz.
                </p>
                {!staff.length && <p>Bu ekip için henüz görev adımı yok.</p>}
                {staff.map((a) => (
                  <div key={a.id} className="load-row">
                    <a href={linkTo(project.id, "ajanlar", a.id)}>{agentName(a.id)}</a>
                    <span>{a.open} açık</span>
                    <span>{a.ok} tamamlandı</span>
                    <span>{a.fail} hata</span>
                    <Button onClick={() => openTask(a.id)}>İş ata</Button>
                  </div>
                ))}
              </section>
              <section className="lab">
                <h2>Proje kullanımı</h2>
                {data?.usage.map((r) => (
                  <p key={r.provider}>
                    <b>{providerLabels[r.provider]}</b> · {r.calls} çalıştırma ·{" "}
                    {r.ms === null ? "Süre bilinmiyor" : formatDuration(r.ms)} ·{" "}
                    {r.tokens === null ? "Token bilgisi yok" : r.tokens + " token (" + r.known + " ölçüm)"}
                  </p>
                ))}
                <a href={linkTo(project.id, "kullanim")}>Hesap ve kota durumunu gör</a>
              </section>
              <WorldProgress tasks={items} />
            </>
          );
        }}
      </Loading>
    </>
  );
}

type Version = Omit<Snapshot, "files">;
export function Versions() {
  const { project } = useOffice();
  const path = projectPath(project.id, "/studio");
  const list = useData<Version[]>(path);
  const [left, from] = useState(0);
  const [right, to] = useState(0);
  const [filter, search] = useState("");
  const [confirm, show] = useState<{ version: number; head: number; file: string } | null>(null);
  const action = useAction();
  const all = list.data ?? [],
    head = all[0]?.version;
  const before = useData<Snapshot>(head ? path + "/" + (left || Math.max(1, head - 1)) : null);
  const after = useData<Snapshot>(head ? path + "/" + (right || head) : null);
  const tools = linkTo(project.id, "araclar");
  function restore() {
    if (!confirm || !before.data || !after.data) return;
    const { head: base, version, file } = confirm;
    const source = before.data.version === version ? before.data : after.data;
    if (source.version !== version || base !== head) return;
    void action.run(async () => {
      let files = source.files;
      if (file) {
        const current = await api<Snapshot>("GET", path + "/" + base);
        const chosen = files.find((f) => f.path === file)!;
        files = current.files.map((f) => (f.path === file ? chosen : f));
        if (!current.files.some((f) => f.path === file)) files.push(chosen);
      }
      await api("POST", path, {
        version: base,
        files,
        message: ("v" + version + " geri alındı" + (file ? " · " + file : "")).slice(0, 120),
      });
      from(base);
      to(0);
      show(null);
    }, "Yeni sürüm oluşturuldu. Önceki sürümler korunuyor.");
  }
  const options = all.map((v) => (
    <option key={v.version} value={v.version}>
      v{v.version} · {v.message}
    </option>
  ));
  return (
    <>
      <Heading
        actions={
          <a className="button" href={tools}>
            Araçlar
          </a>
        }
      >
        Sürümler
      </Heading>
      <Problem text={before.error ?? after.error ?? action.error} />
      <Loading source={list}>
        {(items) =>
          !items.length ? (
            <section className="lab">
              <h2>İlk kaydı oluştur</h2>
              <p>Araçlar ekranında veya görev stüdyosunda sürüm kaydettiğinizde geçmiş burada görünür.</p>
            </section>
          ) : (
            <>
              <p>
                Güncel sürüm v{head} ·{" "}
                <a href={path + "/git.bundle"} download>
                  Git geçmişini indir
                </a>
              </p>
              <div className="split">
                {[before.data, after.data].map((v, i) => (
                  <section key={i} className="lab">
                    <Field label={i ? "İkinci sürüm" : "İlk sürüm"}>
                      {(p) => (
                        <select
                          {...p}
                          value={v?.version ?? ""}
                          onChange={(e) => (i ? to : from)(Number(e.target.value))}
                        >
                          {options}
                        </select>
                      )}
                    </Field>
                    {v && (
                      <>
                        <p>
                          {formatTime(v.created)} · {v.files.length} dosya
                        </p>
                        <div className="actions">
                          <Button onClick={() => download("surum-" + v.version + ".zip", archive(v.files))}>
                            ZIP indir
                          </Button>
                          {v.version !== head && (
                            <Button onClick={() => show({ head, version: v.version, file: "" })}>
                              v{v.version} sürümünü geri al
                            </Button>
                          )}
                        </div>
                        {v.files.map((f) => (
                          <div key={f.path} className="load-row">
                            <span>{f.path}</span>
                            {v.version !== head && (
                              <Button
                                aria-label={f.path + " dosyasını v" + v.version + " sürümünden al"}
                                onClick={() => show({ head, version: v.version, file: f.path })}
                              >
                                Dosyayı al
                              </Button>
                            )}
                          </div>
                        ))}
                      </>
                    )}
                  </section>
                ))}
              </div>
              <section className="lab">
                <h2>Değişiklikler</h2>
                {before.data &&
                  after.data &&
                  (JSON.stringify(before.data.files) === JSON.stringify(after.data.files) ? (
                    <p>Dosyalar aynı.</p>
                  ) : (
                    <Compare left={before.data.files} right={after.data.files} />
                  ))}
              </section>
              <section className="lab">
                <h2>Sürüm geçmişi</h2>
                <Field label="Sürüm mesajında ara">
                  {(p) => <input {...p} type="search" value={filter} onChange={(e) => search(e.target.value)} />}
                </Field>
                {items
                  .filter((v) => v.message.toLocaleLowerCase("tr").includes(filter.toLocaleLowerCase("tr")))
                  .map((v) => (
                    <div className="load-row" key={v.version}>
                      <strong>
                        v{v.version} · {v.message}
                      </strong>
                      <small>{formatTime(v.created)}</small>
                      <Button
                        onClick={() => {
                          from(v.version);
                          to(head);
                          window.scrollTo(0, 0);
                        }}
                      >
                        Güncelle karşılaştır
                      </Button>
                    </div>
                  ))}
              </section>
            </>
          )
        }
      </Loading>
      {confirm && (
        <Dialog title="Geri almayı onayla" onClose={() => show(null)}>
          <p>
            v{confirm.version} içinden {confirm.file || "tüm dosyalar"} alınarak v{confirm.head + 1} oluşturulacak. Eski
            sürümler korunur. Açık taslaklar değişmez.
          </p>
          {confirm.head !== head && <p>Yeni sürüm kaydedildi. Karşılaştırmayı yenileyin.</p>}
          <Problem text={action.error} />
          <Button disabled={action.busy || head !== confirm.head} tone="primary" onClick={restore}>
            Yeni sürüm olarak geri al
          </Button>
        </Dialog>
      )}
    </>
  );
}
