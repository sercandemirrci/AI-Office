import type { Approval, ApprovalAction } from "../../server/approvals/approvals.ts";
import { api } from "../api.ts";
import { useOffice } from "../context.ts";
import { approvalActions, approvalLabels, formatTime } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { Button, Heading, Loading, Problem } from "../ui.tsx";

const approveLabels: Record<ApprovalAction, string> = {
  kayit_sil: "Onayla ve kalıcı sil", yetki_genislet: "Onayla", dosya_sil: "Onayla ve kalıcı sil", yedek_sil: "Onayla ve kalıcı sil", dis_gonder: "Onayla ve gönder",
  arac_cagrisi: "İzin ver ve çalıştır",
};
const permanent: ApprovalAction[] = ["dosya_sil", "yedek_sil", "kayit_sil"];

export function Approvals() {
  const { projects } = useOffice();
  const approvals = useData<Approval[]>("/api/approvals");
  const action = useAction();
  const decide = (item: Approval, what: "approve" | "reject") => void action.run(
    () => api("POST", `/api/approvals/${item.id}/${what}`, { digest: item.digest }), what === "approve" ? "Onaylandı ve uygulandı." : "Reddedildi.",
  );
  return (
    <>
      <Heading>Onaylar</Heading>
      <p className="lead">Her onay yalnızca burada yazan işlem için, bir kez geçerlidir. Hedef değişirse veya 30 dakika geçerse geçersiz olur.</p>
      <Problem text={action.error} />
      <Loading source={approvals}>
        {(items) => {
          const pending = items.filter((item) => item.status === "pending");
          const past = items.filter((item) => item.status !== "pending");
          return (
            <>
              <section>
                <h2>Karar bekleyenler</h2>
                {pending.length === 0 && <p className="hint">Bekleyen onay yok.</p>}
                {pending.map((item) => (
                  <article key={item.id} className="approval" aria-label={item.preview.title}>
                    <h3>{item.preview.title}</h3>
                    <dl>
                      <dt>İşlem</dt><dd>{approvalActions[item.action]}</dd>
                      <dt>Hedef</dt><dd>{item.target}</dd>
                      {item.projectId && <><dt>Proje</dt><dd>{projects.find((project) => project.id === item.projectId)?.name}</dd></>}
                      <dt>{item.action === "arac_cagrisi" ? "Neden" : "Şu an"}</dt><dd>{item.preview.before}</dd>
                      <dt>{item.action === "dis_gonder" ? "Gönderilecek metin" : item.action === "arac_cagrisi" ? "Araca gidecek girdi" : "Onaydan sonra"}</dt><dd className="text">{item.preview.after}</dd>
                      <dt>Geri alma</dt><dd>{item.preview.undo}</dd>
                      <dt>Son geçerlilik</dt><dd>{formatTime(item.expiresAt)}</dd>
                    </dl>
                    <div className="actions">
                      <Button tone={permanent.includes(item.action) ? "danger" : "primary"} disabled={action.busy} onClick={() => decide(item, "approve")}>
                        {approveLabels[item.action]}
                      </Button>
                      <Button disabled={action.busy} onClick={() => decide(item, "reject")}>Reddet</Button>
                    </div>
                  </article>
                ))}
              </section>
              <section>
                <h2>Karar geçmişi</h2>
                {past.length === 0 && <p className="hint">Henüz karar verilmedi.</p>}
                <ul className="rows">
                  {past.map((item) => (
                    <li key={item.id}><div><p><strong>{item.preview.title}</strong></p><p className="hint">{approvalLabels[item.status]}. {item.result} {item.decidedAt && formatTime(item.decidedAt)}</p></div></li>
                  ))}
                </ul>
              </section>
            </>
          );
        }}
      </Loading>
    </>
  );
}
