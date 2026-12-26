import { useState, useEffect } from "react";
import type { Growth } from "../../server/projects/growth.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { useAction, useData } from "../live.tsx";
import { Button, Field, Loading, Problem, Form } from "../ui.tsx";
import { linkTo } from "../route.ts";

export function Development({ id }: { id: string }) {
  const { project } = useOffice();
  const path = projectPath(project.id, "/agents/" + encodeURIComponent(id) + "/growth");
  const source = useData<Growth>(path);
  return (
    <details className="lab">
      <summary>Gelişim, mentorluk ve hafıza</summary>
      <Loading source={source}>{(data) => <Profile key={id} {...{ data, id, path }} />}</Loading>
    </details>
  );
}

function Profile({ data: d, id, path }: { data: Growth; id: string; path: string }) {
  const { project, agents, agentName } = useOffice();
  const [mentor, coach] = useState(d.mentor);
  const [style, setStyle] = useState(d.style);
  useEffect(() => {
    coach(d.mentor);
    setStyle(d.style);
  }, [d.version, d.mentor, d.style]);
  const [note, write] = useState("");
  const [company, share] = useState(false);
  const action = useAction();
  const ratio = (a: number, b: number) => (b ? "%" + Math.round((100 * a) / b) : "—");
  return (
    <>
      <div className="metrics">
        <div>
          Başarı<strong>{ratio(d.passed, d.passed + d.failed)}</strong>
        </div>
        <div>
          Tamamlanan adım<strong>{d.passed}</strong>
        </div>
        <div>
          Kullanıcı revizyonu<strong>{d.revisions}</strong>
        </div>
        <div>
          İlk kontrolde kabul<strong>{ratio(d.firstPass, d.checked)}</strong>
        </div>
      </div>
      <p className="hint">
        Bu projede sonuçlanan adımlar esas alınır. {d.checked} adım kalite kontrolünden geçti. İptaller dahil edilmez.
      </p>
      <p>
        <b>Öneri · </b>
        {d.failed
          ? "Başarısız adımları inceleyip kabul koşullarını netleştirin."
          : d.revisions
            ? "Yinelenen düzeltmeleri kalıcı bir tercihe dönüştürün."
            : d.checked > d.firstPass
              ? "Mentorunuzla örnek teslim üzerinden ortak bir standart belirleyin."
              : d.checked
                ? "İlk kontrolde kabul edilen çıktıyı örnek olarak saklayın."
                : "Bir sonraki görevde kalite kontrolünü açın."}
      </p>
      <div className="split">
        <Form
          onSubmit={() =>
            void action.run(
              () => api("PUT", path, { style, mentor, version: d.version }),
              "Gelişim profili kaydedildi.",
            )
          }
        >
          <Field label="İletişim tarzı">
            {(p) => (
              <select {...p} value={style} onChange={(e) => setStyle(e.target.value)}>
                {d.styles.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            )}
          </Field>
          <Field
            label="Kalite kontrol mentoru"
            hint="İnceleme istenen adımlarda önce bu uzman seçilir. Etkin değilse otomatik seçim yapılır."
          >
            {(p) => (
              <select {...p} value={mentor} onChange={(e) => coach(e.target.value)}>
                <option value="">Otomatik</option>
                {agents
                  .filter((a) => a.id === mentor || (a.id !== id && a.id !== "genel-mudur" && a.status === "active"))
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            )}
          </Field>
          <Button type="submit" disabled={action.busy}>
            Profili kaydet
          </Button>
        </Form>
        <Form
          onSubmit={() =>
            void action.run(async () => {
              await api("POST", company ? "/api/memory" : projectPath(project.id, "/memory"), {
                kind: company ? "standart" : "karar",
                title: company ? "Şirket standardı · " + note.slice(0, 60) : agentName(id) + " · " + note.slice(0, 60),
                content: note,
                sensitivity: "normal",
                ...(company ? {} : { agentId: id }),
              });
              write("");
            }, "Hafızaya eklendi.")
          }
        >
          {!!d.notes.length && (
            <Field label="Son revizyonlardan aktar">
              {(p) => (
                <select {...p} value="" onChange={(e) => write(e.target.value)}>
                  <option value="">Düzeltme seçin</option>
                  {d.notes.map((n, i) => (
                    <option value={n.text} key={i}>
                      {n.text.slice(0, 80)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <Field label="Öğrenilecek tercih">
            {(p) => <textarea {...p} required maxLength={2000} value={note} onChange={(e) => write(e.target.value)} />}
          </Field>
          <Field
            label="Hafıza kapsamı"
            hint="Onaylanan metin sonraki görevlerde sağlayıcıya iletilebilir. Gizli bilgi yazmayın."
          >
            {(p) => (
              <select {...p} value={Number(company)} onChange={(e) => share(e.target.value === "1")}>
                <option value="0">Yalnız bu ajan ve proje · okuma yetkisiyle</option>
                <option value="1">Şirketin tüm ajanları ve projeleri</option>
              </select>
            )}
          </Field>
          <Button disabled={action.busy || !note.trim()} type="submit">
            Onayla ve öğren
          </Button>{" "}
          <a href={linkTo(project.id, "hafiza")}>Hafızayı yönet</a>
        </Form>
      </div>
      <Problem text={action.error} />
    </>
  );
}
