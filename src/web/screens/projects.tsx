import { useState } from "react";
import type { Project } from "../../server/projects/projects.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { useAction } from "../live.tsx";
import { linkTo } from "../route.ts";
import { Button, Check, Dialog, Field, Form, Heading, Problem } from "../ui.tsx";

function ProjectForm({ project, onClose }: { project: Project | null; onClose(): void }) {
  const [name, setName] = useState(project?.name ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [sharing, setSharing] = useState(project?.providerSharing ?? true);
  const action = useAction();
  const save = () => void action.run(async () => {
    // Paylaşım izni kayıtla birlikte ayarlanır, kapalı istenen proje hiç açık kalmaz.
    const saved = project ?? await api<Project>("POST", "/api/projects", { name, description });
    if (project || !sharing) await api("PATCH", projectPath(saved.id), { name, description, providerSharing: sharing });
    onClose();
    if (!project) location.hash = linkTo(saved.id, "genel");
  }, "Proje kaydedildi.");
  return (
    <Dialog title={project ? "Projeyi düzenle" : "Yeni proje"} onClose={onClose}>
      <Form onSubmit={save}>
        <Field label="Proje adı">{(props) => <input {...props} required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />}</Field>
        <Field label="Açıklama">{(props) => <textarea {...props} rows={3} maxLength={2_000} value={description} onChange={(event) => setDescription(event.target.value)} />}</Field>
        <Check checked={sharing} onChange={setSharing}>Bu projenin verisi Claude ve Codex’e gönderilebilir</Check>
        <p className="hint">Kapatırsan proje yalnızca yerel kayıt olarak kalır, gerçek ajanlar bu projede çalışmaz.</p>
        <Problem text={action.error} />
        <Button type="submit" tone="primary" disabled={action.busy}>Kaydet</Button>
      </Form>
    </Dialog>
  );
}

export function Projects() {
  const { project: current, projects } = useOffice();
  const [editing, setEditing] = useState<Project | "new" | null>(null);
  const action = useAction();
  return (
    <>
      <Heading actions={<Button onClick={() => setEditing("new")}>Yeni proje</Button>}>Projeler</Heading>
      <Problem text={action.error} />
      <ul className="rows">
        {projects.map((item) => (
          <li key={item.id}>
            <div>
              <h2>{item.name}</h2>
              {item.description && <p>{item.description}</p>}
              <p className="hint">
                {item.id === current.id && "Şu an seçili. "}{item.status === "archived" && "Arşivde. "}
                {item.providerSharing ? "Veri sağlayıcılara gönderilebilir." : "Veri sağlayıcılara gönderilmez."}
              </p>
            </div>
            <span className="actions">
              <a className="button" href={projectPath(item.id, "/delivery.zip")} download>ZIP indir</a>
              {item.id !== current.id && <a className="button" href={linkTo(item.id, "genel")} aria-label={`Geç: ${item.name}`}>Geç</a>}
              {item.status === "active" && <Button aria-label={`Düzenle: ${item.name}`} onClick={() => setEditing(item)}>Düzenle</Button>}
              {item.status === "archived" && <Button disabled={action.busy} onClick={() => void action.run(async () => {
                await api("POST", projectPath(item.id, "/delete-request"));
                location.hash = linkTo("genel", "onaylar");
              }, "Silme isteği açıldı.")}>Projeyi sil…</Button>}
              {item.id !== "genel" && (
                <Button aria-label={`${item.status === "active" ? "Arşivle" : "Geri al"}: ${item.name}`} disabled={action.busy}
                  onClick={() => void action.run(() => api("PATCH", projectPath(item.id), { status: item.status === "active" ? "archived" : "active" }), "Proje güncellendi.")}>
                  {item.status === "active" ? "Arşivle" : "Geri al"}
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {editing && <ProjectForm project={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
