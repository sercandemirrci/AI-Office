import { formatName, isPass, mostRequests, pickSpeakers } from "../../server/projects/speakers.ts";
import { Icon } from "../icons.tsx";
import { Prose } from "../prose.tsx";
import { sendOnEnter } from "../ui.tsx";
import { useState, useEffect, useRef } from "react";
import type { Round, Room } from "../../server/projects/rooms.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { useAction, useData } from "../live.tsx";
import { formatTime } from "../labels.ts";
import { Button, Field, Loading, Problem, Form, Status } from "../ui.tsx";
import { Avatar } from "../staff.tsx";
import { linkTo } from "../route.ts";

interface Past extends Round {
  room: string;
  title: string;
  steps: (Round["steps"][number] & { name: string })[];
}
export function History() {
  const { project } = useOffice();
  const [term, search] = useState("");
  const [cursor, go] = useState<number[]>([]);
  const [q, query] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => {
      query(term);
      go([]);
    }, 230);
    return () => clearTimeout(timer);
  }, [term]);
  const data = useData<{ items: Past[]; next: number | null }>(
    projectPath(project.id, "/rooms/history?q=" + encodeURIComponent(q) + "&before=" + (cursor.at(-1) ?? "")),
  );
  return (
    <div className="history">
      <h2>Toplantı geçmişi</h2>
      <Field label="Konuşmalarda ara">
        {(p) => (
          <input
            {...p}
            type="search"
            value={term}
            maxLength={150}
            placeholder="Gündem, konuşmacı veya ifade"
            onChange={(e) => search(e.target.value)}
          />
        )}
      </Field>
      <Loading source={data}>
        {({ items, next }) => (
          <>
            {!items.length && (
              <p className="hint">{q ? "Eşleşen konuşma yok." : "İlk tur başladığında tutanak burada görünecek."}</p>
            )}
            {items.map((r) => (
              <details className="lab-card" key={r.id}>
                <summary>
                  {r.title} · {formatTime(r.created)}
                  <p>{r.question}</p>
                </summary>
                <Status value={r.status} />
                {r.steps.map((s) => (
                  <div key={s.agent}>
                    <strong>{s.name}</strong>
                    {isPass(s.output) ? (
                      <p className="hint">Ekleyecek yeni bir şeyi yoktu.</p>
                    ) : s.output ? (
                      <p className="text">
                        {s.output}
                        {s.output.length >= 1200 ? "…" : ""}
                      </p>
                    ) : (
                      <Status value={s.status} />
                    )}
                  </div>
                ))}
                <div className="actions">
                  <a href={linkTo(project.id, "toplantilar", r.room)}>Odayı aç</a>
                  <a href={linkTo(project.id, "gorevler", r.id)}>Tam tutanak</a>
                </div>
              </details>
            ))}
            <div className="actions">
              {cursor.length > 0 && <Button onClick={() => go(cursor.slice(0, -1))}>Daha yeni</Button>}
              {next && <Button onClick={() => go([...cursor, next])}>Daha eski</Button>}
            </div>
          </>
        )}
      </Loading>
    </div>
  );
}

const settled = ["completed", "failed", "cancelled"];

// Bir sorunun sohbetteki karşılığı: kullanıcının iletisi ve söz alanların yanıtları.
export function Exchange({ round }: { round: Round }) {
  const { project, agentName } = useOffice();
  const path = projectPath(project.id, "/tasks/" + round.id);
  const action = useAction();
  const open = !settled.includes(round.status);
  const stuck = round.steps.find((s) => ["waiting_connection", "waiting_quota", "waiting_user", "interrupted", "failed"].includes(s.status));
  return (
    <li>
      <div className="mine">
        <p className="who">Sen · {formatTime(round.created)}</p>
        <p className="text">{round.question}</p>
      </div>
      {round.steps.map((s) =>
        isPass(s.output) ? (
          <p className="aside" key={s.agent}>{agentName(s.agent)} dinledi, ekleyecek yeni bir şeyi yok.</p>
        ) : s.output ? (
          <div className="theirs" key={s.agent}>
            <Avatar id={s.agent} />
            <p className="who">{agentName(s.agent)}</p>
            <Prose text={s.output} />
          </div>
        ) : s.status === "running" ? (
          <div className="theirs" key={s.agent}>
            <Avatar id={s.agent} />
            <p className="who">{agentName(s.agent)}</p>
            <p>
              <span className="typing" aria-hidden="true"><i /><i /><i /></span> yazıyor…
            </p>
          </div>
        ) : null,
      )}
      {stuck && round.status !== "cancelled" && (
        <p className="aside">
          <Status value={stuck.status} /> {agentName(stuck.agent)}: {stuck.detail}{" "}
          {stuck.status === "waiting_connection" ? (
            <a href={linkTo(project.id, "kullanim")}>Hesabı teyit et</a>
          ) : (
            <a href={linkTo(project.id, "gorevler", round.id)}>Ayrıntı</a>
          )}
        </p>
      )}
      {round.status === "cancelled" && <p className="aside">Bu soruyu durdurdun.</p>}
      {open && (
        <div className="aside">
          <Button disabled={action.busy} onClick={() => void action.run(() => api("POST", path + "/cancel"), "Soru durduruldu.")}>
            Soruyu durdur
          </Button>
        </div>
      )}
      <Problem text={action.error} />
    </li>
  );
}

export function Assembly({ arrived, members, end, skip }: { arrived: number; members: string[]; end: () => void; skip: () => void }) {
  const { project, session, agents, departments, agentName } = useOffice();
  const root = projectPath(project.id, "/rooms");
  const [id, setId] = useState("");
  const source = useData<Room & { rounds: Round[] }>(id ? root + "/" + id : null);
  const [question, ask] = useState("");
  const [to, address] = useState("");
  const [small, fold] = useState(false);
  const action = useAction();
  const rounds = source.data?.rounds ?? [];
  const list = useRef<HTMLDivElement>(null);
  const ready = arrived >= members.length;
  const team = agents.filter((a) => a.status === "active");
  // Kimin konuşacağı gönderilmeden görünür. Sunucu aynı işlevle yeniden seçer.
  const floor = question.trim() ? pickSpeakers(question, team, { to: to || undefined, last: rounds[0]?.steps[0]?.agent, departments }) : null;
  const said = rounds[0]?.id + ":" + rounds[0]?.steps.map((s) => s.status).join();
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [said, small]);
  function submit() {
    void action.run(async () => {
      const room =
        id || (await api<{ id: string }>("POST", root + "/assembly", { title: question.trim().slice(0, 88) })).id;
      setId(room);
      await api("POST", root + "/" + room + "/rounds", {
        version: source.data?.version ?? 1, question, vote: false, ...(to ? { to } : {}),
      });
      ask("");
      address("");
    }, "Soru ekibe iletildi.");
  }
  if (small)
    return (
      <Button className="rally-return" onClick={() => fold(false)}>
        ✦ Toplantıya dön · {arrived}/{members.length}
      </Button>
    );
  return (
    <aside className="rally lab" aria-label={formatName}>
      <div className="actions">
        <strong>Görüşme odası</strong>
        <Button aria-label="Toplantıyı küçült" onClick={() => fold(true)}>
          −
        </Button>
      </div>
      {members.length > 30 && <p className="hint">Odadaki ilk 30 kişi 3D görünür. Diğerleri ekrandan katılır.</p>}
      {(!ready || rounds.length === 0) && (
        <div className="assembly-score" data-ready={ready}>
          <strong>{ready ? "✦ Ekip hazır" : "Ekip toplanıyor"}</strong>{" "}
          <b>
            {arrived}/{members.length}
          </b>
          <progress max={members.length || 1} value={arrived} aria-label="Odaya gelenler" />
        </div>
      )}
      {!ready && <Button onClick={skip}>Yürüyüşü atla</Button>}
      {rounds.length === 0 ? (
        <>
          <div className="roll">
            {members.map((m) => (
              <span key={m} title={agentName(m)}>
                <Avatar id={m} />
              </span>
            ))}
          </div>
          <p className="hint">Aklındakini sor. Konunun sahibi yanıtlar, söyleyecek sözü olan ilgili kişiler ekler.</p>
        </>
      ) : (
        <div className="talk" ref={list} role="log" aria-label="Toplantı sohbeti" tabIndex={0}>
          <ol className="chat">
            {rounds.slice().reverse().map((r) => <Exchange key={r.id} round={r} />)}
          </ol>
        </div>
      )}
      <Form className="talk-form" onSubmit={submit}>
        <Field label="Kime">
          {(p) => (
            <select {...p} value={to} onChange={(e) => address(e.target.value)}>
              <option value="">Konunun sahibine</option>
              {team.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="Ofise seslen">
          {(p) => (
            <textarea onKeyDown={sendOnEnter} title="Enter ile gönder, Shift + Enter ile yeni satıra geç"
              {...p}
              rows={2}
              maxLength={1000}
              value={question}
              onChange={(e) => ask(e.target.value)}
              placeholder="Örneğin: Sitemiz neden yavaş açılıyor?"
            />
          )}
        </Field>
        <Button
          tone="primary"
          type="submit"
          aria-label="Gönder"
          title="Gönder"
          disabled={
            !question.trim() ||
            action.busy ||
            !!source.data?.active ||
            (!!id && !source.data) ||
            project.status !== "active"
          }
        >
          <Icon name="gonder" />
        </Button>
        <p className="hint">
          {source.data?.active
            ? "Yanıtlar bitince yeni soru gönderebilirsin."
            : floor
              ? <>Yanıtlayacak: <b>{agentName(floor.lead)}</b>{floor.others.length > 0 && <> · Söz alabilir: {floor.others.map(agentName).join(", ")}</>} · </>
              : "Bir kişiye veya birime adıyla da seslenebilirsin."}{" "}
          {session.mode === "demo" ? "Demo, kota harcamaz." : floor ? "En çok " + mostRequests(floor) + " istek." : "Her konuşan bir istek harcar."}
        </p>
      </Form>
      <Problem text={action.error ?? source.error} />
      <div className="actions">
        {id && <a href={linkTo(project.id, "toplantilar", id)}>Tutanak ve pano</a>}
        <Button disabled={action.busy} onClick={end}>
          {source.data?.active ? "Odadan ayrıl" : "Toplantıyı bitir"}
        </Button>
      </div>
    </aside>
  );
}
