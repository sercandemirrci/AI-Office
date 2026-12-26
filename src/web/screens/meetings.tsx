import { sendOnEnter } from "../ui.tsx";
import { formatName } from "../../server/projects/speakers.ts";
import { Exchange, History } from "./assembly.tsx";
import { Avatar } from "../staff.tsx";
import { useState } from "react";
import type { Room, Round, Card } from "../../server/projects/rooms.ts";
import { useOffice } from "../context.ts";
import { projectPath, api } from "../api.ts";
import { useData, useAction } from "../live.tsx";
import { linkTo, navigate } from "../route.ts";
import { Button, Check, Field, Form, Heading, Loading, Problem, Status } from "../ui.tsx";

export function Meetings({ id }: { id: string | null }) {
  const { project, agents, departments, agentName } = useOffice();
  const path = projectPath(project.id, "/rooms");
  const list = useData<Room[]>(!id ? path : null);
  const room = useData<Room & { rounds: Round[] }>(id ? path + "/" + encodeURIComponent(id) : null);
  const [title, name] = useState("");
  const [format, choose] = useState("Toplantı");
  const [members, invite] = useState<string[]>([]);
  const action = useAction();
  const max = format === "İkili görüşme" ? 2 : 6;
  const active = agents.filter((a) => a.status === "active" && a.id !== "genel-mudur");
  if (id)
    return (
      <>
        <a href={linkTo(project.id, "toplantilar")}>Tüm toplantılar</a>
        <Loading source={room}>{(data) => <Board room={data} path={path + "/" + data.id} />}</Loading>
      </>
    );
  return (
    <>
      <Heading>Toplantılar</Heading>
      <div className="split">
        <section className="lab">
          <h2>Departmanlar</h2>
          <p className="hint">
            Bir ekibi seçince yeni odanın davet listesi hazırlanır. Katılımcıları değiştirebilirsiniz.
          </p>
          <ul className="room-tiles">
            {departments
              .filter((d) => d.status === "active")
              .map((d) => {
                const team = active.filter((a) => a.departmentId === d.id).slice(0, max);
                return team.length ? (
                  <li key={d.id}>
                    <Button
                      className="room-tile"
                      data-room={d.id}
                      onClick={() => {
                        invite(team.map((agent) => agent.id));
                        if (!title.trim()) name(d.name + " toplantısı");
                        document.querySelector<HTMLInputElement>(".room-form input")?.focus();
                      }}
                    >
                      <span className="room-name">{d.name}</span>
                      <span className="room-state">{team.length} kişi</span>
                      <span className="faces">
                        {team.map((agent) => (
                          <Avatar key={agent.id} id={agent.id} />
                        ))}
                      </span>
                    </Button>
                  </li>
                ) : null;
              })}
          </ul>
          <History/>
          <h2>Toplantı odaları</h2>
          <Loading source={list}>
            {(items) =>
              items.length ? (
                items.map((r) => (
                  <article className="lab-card" key={r.id}>
                    <a href={linkTo(project.id, "toplantilar", r.id)}>
                      <b>{r.title}</b>
                    </a>{" "}
                    · {r.active ? "Söz sırası devam ediyor" : r.format}
                    <p>{r.members.map(agentName).join(" · ")}</p>
                  </article>
                ))
              ) : (
                <p>İlk konuyu belirleyip katılımcıları davet edin.</p>
              )
            }
          </Loading>
        </section>
        <section className="lab">
          <h2>Yeni oda</h2>
          <Form
            className="room-form"
            onSubmit={() =>
              void action.run(async () => {
                const r = await api<{ id: string }>("POST", path, { title, members, format });
                navigate(linkTo(project.id, "toplantilar", r.id));
              }, "Oda hazır.")
            }
          >
            <Field label="Gündem">
              {(p) => <input {...p} required maxLength={100} value={title} onChange={(e) => name(e.target.value)} />}
            </Field>
            <Field label="Görüşme biçimi">
              {(p) => (
                <select
                  {...p}
                  value={format}
                  onChange={(e) => {
                    choose(e.target.value);
                    invite([]);
                  }}
                >
                  <option>Toplantı</option>
                  <option>Beyin fırtınası</option>
                  <option>İkili görüşme</option>
                </select>
              )}
            </Field>
            <p className="hint">Seçim sırasıyla konuşurlar. En fazla {max} uzman seçin.</p>
            <div className="lab-grid">
              {active.map((a) => (
                <Check
                  key={a.id}
                  checked={members.includes(a.id)}
                  disabled={members.length >= max && !members.includes(a.id)}
                  onChange={(on) => invite(on ? [...members, a.id].slice(0, max) : members.filter((v) => v !== a.id))}
                >
                  {a.name}
                </Check>
              ))}
            </div>
            <p>
              {members.map(agentName).join(" → ")} {format !== "İkili görüşme" && " · Genel Müdür özetler"}
            </p>
            <Button tone="primary" type="submit" disabled={members.length < 2 || action.busy}>
              Odayı oluştur
            </Button>
            <Problem text={action.error} />
          </Form>
        </section>
      </div>
    </>
  );
}

const lanes = ["Fikirler", "Değerlendirme", "Kararlar"];
function Board({ room: r, path }: { room: Room & { rounds: Round[] }; path: string }) {
  const { project, agentName, session } = useOffice();
  const [question, ask] = useState("");
  const [vote, poll] = useState(false);
  const general = r.format === formatName;
  const [text, write] = useState("");
  const action = useAction();
  const update = (cards: Card[]) =>
    action.run(async () => {
      await api("PUT", path, { cards, version: r.version });
      if (cards.length > r.cards.length) write("");
    }, "Pano güncellendi.");
  const change = (i: number, values: Partial<Card>) =>
    void update(r.cards.map((c, j) => (j === i ? { ...c, ...values } : c)));
  const makeTask = (c: Card) =>
    void action.run(async () => {
      const t = await api<{ id: string }>("POST", projectPath(project.id, "/tasks"), {
        request: r.title + " · " + c.text,
        requestKey: "karar-" + r.id + "-" + r.cards.indexOf(c),
      });
      navigate(linkTo(project.id, "gorevler", t.id));
    }, "Karar planlanmak üzere gönderildi.");
  return (
    <>
      <Heading>{r.title}</Heading>
      <p>
        {general ? r.format + " · Soruyu konunun sahibi yanıtlar, ilgili kişiler ekler." : <>{r.format} · {r.members.map(agentName).join(" → ")} {r.format !== "İkili görüşme" && " → Genel Müdür"}</>}
      </p>
      <section className="lab">
        <h2>Ortak pano</h2>
        <Form onSubmit={() => void update([...r.cards, { text, lane: 0, vote: false }])}>
          <Field label="Fikir veya öneri">
            {(p) => <textarea {...p} maxLength={500} value={text} onChange={(e) => write(e.target.value)} />}
          </Field>
          <div>
            <Button type="submit" disabled={!text.trim() || action.busy || r.cards.length >= 24}>
              Panoya ekle
            </Button>
          </div>
        </Form>
        <div className="pinboard">
          {lanes.map((lane, k) => (
            <div
              className="lane"
              key={lane}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const i = r.cards.findIndex(
                  (_, i) => e.dataTransfer.getData("application/x-office-card") === r.id + "-" + i,
                );
                if (i >= 0) change(i, { lane: k });
              }}
            >
              <b>{lane}</b>
              {r.cards.map(
                (c, i) =>
                  c.lane === k && (
                    <article
                      className="lab-card"
                      key={i}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData("application/x-office-card", r.id + "-" + i)}
                    >
                      <p>
                        {i + 1}. {c.text}
                      </p>
                      <select
                        aria-label={"Kart " + (i + 1) + " sütunu"}
                        value={k}
                        onChange={(e) => change(i, { lane: Number(e.target.value) })}
                      >
                        {lanes.map((l, j) => (
                          <option key={l} value={j}>
                            {l}
                          </option>
                        ))}
                      </select>
                      <Check checked={c.vote} onChange={(vote) => change(i, { vote })}>
                        Destekliyorum
                      </Check>
                      {k === 2 && (
                        <Button disabled={action.busy} onClick={() => makeTask(c)}>
                          Göreve dönüştür
                        </Button>
                      )}
                    </article>
                  ),
              )}
            </div>
          ))}
        </div>
        <Form
          onSubmit={() =>
            void action.run(async () => {
              await api("POST", path + "/rounds", { question, vote, version: r.version });
              ask("");
              poll(false);
            }, "Konuşma turu başladı.")
          }
        >
          <Field
            label="Ekibe sor"
            hint={general && !vote ? "Soru, pano ve sohbetin son bölümü konuşanlara iletilir." : "Soru, pano, son tamamlanan turun özeti ve bu turdaki önceki yanıtlar konuşmacılara iletilir."}
          >
            {(p) => <textarea onKeyDown={sendOnEnter} title="Enter ile gönder, Shift + Enter ile yeni satıra geç" {...p} maxLength={1000} value={question} onChange={(e) => ask(e.target.value)} />}
          </Field>
          <Check checked={vote} onChange={poll}>
            Uzmanlar panodaki kartları oylasın
          </Check>
          <div className="actions">
            <Button
              tone="primary"
              type="submit"
              disabled={action.busy || r.active || !question.trim() || (vote && r.cards.length < 2)}
            >
              {r.active ? "Tur sürüyor" : "Turu başlat"}
            </Button>
            <span className="hint">
              {session.mode === "demo"
                ? "Demo yanıtları ve oyları sentetiktir."
                : vote || !general ? r.members.length + (r.format === "İkili görüşme" ? 0 : 1) + " konuşmacı, her biri bir istek harcar." : "Soruyla ilgili en çok birkaç kişi konuşur, her biri bir istek harcar."}
            </span>
          </div>
        </Form>
        <Problem text={action.error} />
      </section>
      <h2>Toplantı tutanakları</h2>
      {general && r.rounds.length > 0 && (
        <section className="lab"><ol className="chat" aria-label="Toplantı sohbeti">{r.rounds.filter((round) => !round.ballot.length).reverse().map((round) => <Exchange key={round.id} round={round} />)}</ol></section>
      )}
      {r.rounds.filter((round) => !general || round.ballot.length > 0).map((round) => (
        <section className="lab" key={round.id}>
          <div className="actions">
            <strong>{round.question}</strong>
            <Status value={round.status} />
            <a href={linkTo(project.id, "gorevler", round.id)}>Tur ayrıntıları</a>
          </div>
          {round.ballot.map((c, i) => (
            <p key={i}>
              {
                round.steps.filter(
                  (s) => s.agent !== "genel-mudur" && s.output?.trim().split("\n").at(-1) === "OY: " + (i + 1),
                ).length
              }{" "}
              uzman oyu · {c}
            </p>
          ))}
          {round.steps.map((s) => (
            <article className="lab-card" key={s.agent}>
              <b>{agentName(s.agent)}</b> <Status value={s.status} />
              {s.output && (
                <>
                  <p className="text">{s.output}</p>
                  <Button
                    onClick={() => {
                      write(s.output!.slice(0, 500));
                      document.querySelector<HTMLTextAreaElement>(".lab textarea")?.focus();
                    }}
                  >
                    Kart olarak düzenle
                  </Button>
                </>
              )}
            </article>
          ))}
        </section>
      ))}
    </>
  );
}
