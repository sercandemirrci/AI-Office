import { useState } from "react";
import type { StoredFile } from "../../server/projects/files.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { formatTime } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { linkTo } from "../route.ts";
import { Downloads, isBinary, isPicture, Pictures } from "./connections.tsx";
import { Button, Check, Dialog, Field, Form, Heading, Loading, Problem } from "../ui.tsx";

const formatSize = (bytes: number) => (bytes < 1024 ? `${bytes} bayt` : `${(bytes / 1024).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} KB`);

function AddFile({ base, onClose }: { base: string; onClose(): void }) {
  const [name, setName] = useState("");
  const [content, setContent] = useState("");
  const action = useAction();
  const read = (file: File | undefined) => file && void action.run(async () => {
    // Metin olmayan dosya bozuk karakterlerle kaydedilmesin.
    const text = await file.text();
    if (text.includes("\uFFFD") || text.includes("\u0000")) throw new Error("Yalnızca UTF-8 metin dosyaları eklenebilir.");
    setName(file.name);
    setContent(text);
  });
  return (
    <Dialog title="Belge ekle" onClose={onClose}>
      <Form onSubmit={() => void action.run(async () => { await api("POST", base, { name, content }); onClose(); }, "Belge eklendi.")}>
        <Field label="Bilgisayardan metin dosyası seç" hint="İstersen aşağıya doğrudan da yazabilirsin.">{(props) => <input {...props} type="file" onChange={(event) => read(event.target.files?.[0])} />}</Field>
        <Field label="Dosya adı" hint="Aynı ad yeni bir sürüm oluşturur.">{(props) => <input {...props} required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />}</Field>
        <Field label="İçerik">{(props) => <textarea {...props} rows={8} maxLength={500_000} value={content} onChange={(event) => setContent(event.target.value)} />}</Field>
        <Problem text={action.error} />
        <Button type="submit" tone="primary" disabled={action.busy}>Belgeyi ekle</Button>
      </Form>
    </Dialog>
  );
}

function Preview({ base, file, onClose }: { base: string; file: StoredFile; onClose(): void }) {
  const [text, setText] = useState<string | null>(null);
  const action = useAction();
  const show = () => void action.run(async () => {
    const response = await fetch(`${base}/${file.id}`);
    if (!response.ok) throw new Error("Dosya okunamadı.");
    setText(await response.text());
  });
  return (
    <Dialog title={file.name} onClose={onClose}>
      <Problem text={action.error} />
      {isPicture(file) ? <Pictures files={[file]} projectId={file.projectId} />
        : isBinary(file) ? <><p className="hint">3D dosya. Blender veya bir GLB görüntüleyiciyle açılır.</p><Downloads files={[file]} projectId={file.projectId} /></> : text === null ? <Button onClick={show} disabled={action.busy}>İçeriği göster</Button> : <pre tabIndex={0} aria-label="Dosya içeriği">{text}</pre>}
    </Dialog>
  );
}

export function Archive() {
  const { project } = useOffice();
  const base = projectPath(project.id, "/files");
  const files = useData<StoredFile[]>(base);
  const [kind, setKind] = useState<"" | StoredFile["kind"]>("");
  const [archived, setArchived] = useState(false);
  const [open, setOpen] = useState<StoredFile | "new" | null>(null);
  const [requested, setRequested] = useState(false);
  const action = useAction();
  return (
    <>
      <Heading actions={project.status === "active" && <Button onClick={() => setOpen("new")}>Belge ekle</Button>}>Arşiv</Heading>
      <div className="toolbar">
        <Field label="Tür">
          {(props) => (
            <select {...props} value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
              <option value="">Hepsi</option><option value="rapor">Teslim raporları</option><option value="belge">Belgeler</option>
            </select>
          )}
        </Field>
        <Check checked={archived} onChange={setArchived}>Arşivlenenleri göster</Check>
      </div>
      <Problem text={action.error} />
      {requested && <p role="status">Silme isteği açıldı. <a href={linkTo(project.id, "onaylar")}>Onaylar ekranında karar ver</a></p>}
      <Loading source={files}>
        {(all) => {
          const items = all.filter((file) => (!kind || file.kind === kind) && (archived || file.status === "active"));
          return items.length === 0 ? <p className="hint">Dosya yok. Tamamlanan her görevin raporu buraya eklenir.</p> : (
            <ul className="rows">
              {items.map((file) => (
                <li key={file.id}>
                  <div>
                    <h2>{file.name}</h2>
                    <p className="hint">
                      {file.kind === "rapor" ? "Teslim raporu" : "Belge"} · sürüm {file.version} · {formatSize(file.size)} · {formatTime(file.createdAt)}
                      {file.status === "archived" && " · Arşivde"}
                    </p>
                    {file.taskId && <p><a href={linkTo(project.id, "gorevler", file.taskId)}>Görevine git</a></p>}
                  </div>
                  <span className="actions">
                    <Button aria-label={`Aç: ${file.name}, sürüm ${file.version}`} onClick={() => setOpen(file)}>Aç</Button>
                    <a className="button" href={`${base}/${file.id}`} download={file.name} aria-label={`İndir: ${file.name}, sürüm ${file.version}`}>İndir</a>
                    <Button aria-label={`${file.status === "active" ? "Arşivle" : "Geri al"}: ${file.name}, sürüm ${file.version}`} disabled={action.busy}
                      onClick={() => void action.run(() => api("PUT", `${base}/${file.id}/status`, { status: file.status === "active" ? "archived" : "active" }), "Dosya güncellendi.")}>
                      {file.status === "active" ? "Arşivle" : "Geri al"}
                    </Button>
                    {file.status === "archived" && (
                      <Button tone="danger" aria-label={`Kalıcı sil…: ${file.name}, sürüm ${file.version}`} disabled={action.busy}
                        onClick={() => void action.run(async () => { await api("POST", `${base}/${file.id}/delete-request`); setRequested(true); }, "Silme isteği açıldı.")}>Kalıcı sil…</Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          );
        }}
      </Loading>
      {open === "new" && <AddFile base={base} onClose={() => setOpen(null)} />}
      {open && open !== "new" && <Preview base={base} file={open} onClose={() => setOpen(null)} />}
    </>
  );
}
