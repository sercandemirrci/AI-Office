import { useState } from "react";
import type { SourceFile, Snapshot } from "../../server/projects/studio.ts";
import { useOffice } from "../context.ts";
import { api, projectPath } from "../api.ts";
import { useAction, useData } from "../live.tsx";
import { Button, Field, Heading, Loading, Problem } from "../ui.tsx";
import { linkTo, navigate } from "../route.ts";
import { archive, download, safePath } from "./exports.ts";
import { Documents, CanvasArt, Research, Terminal } from "./instruments.tsx";
import { Preview } from "./preview.tsx";

type Revision = Omit<Snapshot, "files">;
const starter: SourceFile[] = [
  {
    path: "index.html",
    content:
      "<main>\n  <small>AI OFFICE / 01</small>\n  <h1>Yeni çalışma</h1>\n  <p>İlk ekranını düzenle.</p>\n  <button>Keşfet</button>\n</main>",
  },
  {
    path: "styles.css",
    content:
      "body {background:#122b38;color:white;font:18px system-ui;margin:0}\nmain {padding:12%}\nh1 {font-size:clamp(2rem,6vw,5rem);margin:.4em 0}\nsmall {color:#82e2cb;letter-spacing:.2em}\nbutton {padding:1em 2em;border:0;border-radius:2em;background:#82e2cb}",
  },
  { path: "veriler.csv", content: "Dönem;Teslim;Revizyon\nOcak;12;3\nŞubat;15;2\nMart;19;1" },
  {
    path: "kontrol.js",
    content:
      'const toplam = [12,15,19].reduce((a,b)=>a+b,0);\nif(toplam!==46)throw Error();\n"Kontrol geçti · "+toplam',
  },
];
const drafts = new Map<string, { files: SourceFile[]; version: number }>();
export function Tools() {
  const { project } = useOffice();
  const path = projectPath(project.id, "/studio");
  const all = useData<Revision[]>(path);
  return (
    <>
      <Heading actions={<><a className="button" href={linkTo(project.id,"arastirma")}>Araştırma defteri</a><a className="button" href={linkTo(project.id,"surumler")}>Sürüm yönetimi</a></>}>Araçlar</Heading>
      <Loading source={all}>{(history) => <LoadStudio {...{ path, history }} />}</Loading>
    </>
  );
}
function LoadStudio({ path, history }: { path: string; history: Revision[] }) {
  const [start] = useState(history[0]?.version);
  const initial = useData<Snapshot>(start ? path + "/" + start : null);
  return start ? (
    <Loading source={initial}>{(s) => <Editor {...{ path, history }} initial={s} />}</Loading>
  ) : (
    <Editor {...{ path, history }} initial={{ version: 0, files: starter }} />
  );
}
export const serialize = (files: SourceFile[]) =>
  files.map((f) => "~~~dosya " + f.path + "\n" + f.content + "\n~~~").join("\n");
export function Compare({ left, right }: { left: SourceFile[]; right: SourceFile[] }) {
  const names = [...new Set([...left, ...right].map((f) => f.path))];
  return (
    <>
      {names.map((name) => {
        const a = left.find((f) => f.path === name)?.content;
        const b = right.find((f) => f.path === name)?.content;
        if (a === b) return null;
        const x = a?.split("\n") ?? [],
          y = b?.split("\n") ?? [];
        const lines = Array.from({ length: Math.max(x.length, y.length) }, (_, i) => i).filter((i) => x[i] !== y[i]);
        return (
          <details key={name}>
            <summary>
              {name} · {a === undefined ? "Yeni" : b === undefined ? "Kaldırıldı" : lines.length + " farklı satır"}
            </summary>
            <pre className="lab-console">
              {lines
                .slice(0, 120)
                .map((i) => i + 1 + " − " + (x[i] ?? "") + "\n    + " + (y[i] ?? ""))
                .join("\n")}
            </pre>
          </details>
        );
      })}
    </>
  );
}

function Editor({
  path,
  history,
  initial,
}: {
  path: string;
  history: Revision[];
  initial: { files: SourceFile[]; version: number };
}) {
  const { agents, project, session } = useOffice();
  const key = session.mode + path;
  const [base, accept] = useState(initial);
  const [files, set] = useState(drafts.get(key)?.files ?? base.files);
  const [version, advance] = useState(drafts.get(key)?.version ?? base.version);
  const [index, select] = useState(0);
  const [tab, choose] = useState("Önizleme");
  const [name, rename] = useState("");
  const [msg, write] = useState("");
  const [id, pick] = useState("");
  const [note, ask] = useState("");
  const [old, checkout] = useState(0);
  const snapshot = useData<Snapshot>(old ? path + "/" + old : null);
  const action = useAction();
  const file = files[index];
  const change = (items: SourceFile[], v = version) => {
    drafts.set(key, { files: items, version: v });
    set(items);
    advance(v);
  };
  const add = (f: SourceFile) => {
    if (
      !safePath(f.path) ||
      files.some((i) => i.path.toLowerCase() === f.path.toLowerCase()) ||
      files.length >= 60 ||
      f.content.length > 500000
    )
      throw Error("Geçerli ve benzersiz bir ad kullanın. En fazla 60 dosya, dosya başına 500 bin karakter.");
    change([...files, f]);
    select(files.length);
    rename("");
    choose("Önizleme");
  };
  const save = () =>
    void action.run(async () => {
      const data = await api<{ version: number }>("POST", path, { files, version, message: msg });
      accept({ files, version: data.version });
      advance(data.version);
      drafts.delete(key);
      write("");
      checkout(0);
    }, "Sürüm kaydedildi.");
  const dirty = !version || files !== base.files;
  const html = /\.html?$/i.test(file.path) ? file : files.find((f) => /\.html?$/i.test(f.path));
  const preview = html ? serialize([html, ...files.filter((f) => /\.css$/i.test(f.path))]) : file.content;
  return (
    <>
      <div className="actions save-bar">
        <strong>
          {project.name} · {version ? "v" + version : "Örnek çalışma"}
        </strong>
        <input
          aria-label="Sürüm mesajı"
          placeholder="Değişiklik özeti"
          maxLength={120}
          value={msg}
          onChange={(e) => write(e.target.value)}
        />
        <Button tone="primary" disabled={action.busy || !msg.trim() || !dirty} onClick={save}>
          Sürüm kaydet
        </Button>
        <Button onClick={() => void action.run(async () => download("dosyalar.zip", archive(files)))}>ZIP indir</Button>
        {!!history.length && (
          <a className="button" href={path + "/git.bundle"} download>
            Git paketi indir
          </a>
        )}
      </div>
      <p className="hint">
        {dirty ? "Kaydedilmemiş taslak yalnız bu sekme açıkken korunur." : "Son değişiklikler kayıtlı."} Dosyalar bu
        projenin yerel veritabanında saklanır. Gizli bilgi eklemeyin.
      </p>
      <Problem text={action.error} />
      <div className="lab editor">
        <aside>
          <h2>Dosyalar</h2>
          {files.map((f, i) => (
            <Button
              key={f.path}
              aria-pressed={index === i}
              onClick={() => {
                select(i);
                choose(/\.csv$/i.test(f.path) ? "Veri ve belge" : "Önizleme");
              }}
            >
              {f.path}
            </Button>
          ))}
          <input
            placeholder="src/yeni.txt"
            aria-label="Yeni dosya yolu"
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
          <Button onClick={() => void action.run(async () => add({ path: name, content: "" }))}>Dosya oluştur</Button>
          <Field label="Metin içe aktar">
            {(p) => (
              <input
                {...p}
                type="file"
                accept=".csv,.html,.css,.js,.txt,.json,.md,.ts"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f)
                    void action.run(async () => {
                      if (f.size > 500000) throw Error("En fazla 500 KB.");
                      add({ path: f.name, content: await f.text() });
                    });
                }}
              />
            )}
          </Field>
        </aside>
        <div>
          <Field label={file.path}>
            {(p) => (
              <textarea
                {...p}
                className="source-editor"
                spellCheck={false}
                value={file.content}
                maxLength={500000}
                disabled={action.busy}
                onChange={(e) =>
                  change(files.map((item, i) => (i === index ? { ...item, content: e.target.value } : item)))
                }
              />
            )}
          </Field>
          <small>
            {file.content.split("\n").length} satır · {file.content.length} karakter
          </small>
        </div>
        <div>
          <div className="actions">
            {["Önizleme", "Veri ve belge", "Görsel", "Araştırma"].map((t) => (
              <Button key={t} aria-pressed={tab === t} onClick={() => choose(t)}>
                {t}
              </Button>
            ))}
          </div>
          <div className="draft-view">
            {tab === "Önizleme" ? (
              <Preview text={preview} />
            ) : tab === "Veri ve belge" ? (
              <Documents text={file.content} />
            ) : tab === "Görsel" ? (
              <CanvasArt add={(f) => void action.run(async () => add(f))} />
            ) : (
              <Research add={(f) => void action.run(async () => add(f))} />
            )}
          </div>
        </div>
      </div>
      <Terminal files={files} file={file} />
      <details className="lab">
        <summary>Sürümler ve farklar · {history.length}</summary>
        <Field label="Karşılaştırılacak sürüm">
          {(p) => (
            <select {...p} value={old} onChange={(e) => checkout(Number(e.target.value))}>
              <option value={0}>Düzenleme başlangıcı</option>
              {history.map((h) => (
                <option key={h.version} value={h.version}>
                  v{h.version} · {h.message}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Compare left={snapshot.data?.files ?? base.files} right={files} />
        {snapshot.data && (
          <Button
            onClick={() => {
              change(snapshot.data!.files, history[0].version);
              select(0);
              write("v" + old + " geri yüklendi");
            }}
          >
            Bu sürümü taslağa geri al
          </Button>
        )}
        {version !== (history[0]?.version ?? 0) && (
          <Button
            onClick={() => {
              if (history[0]) change(files, history[0].version);
            }}
          >
            Güncel sürümü temel al ve taslağı koru
          </Button>
        )}
        <p className="hint">
          Git paketi tüm kayıtlı sürümleri içerir. Yeni klasöre almak için{" "}
          <code>git clone ai-office.bundle calisma</code>
        </p>
      </details>
      <details className="lab">
        <summary>Seçili dosyayı ajana gönder</summary>
        <Field label="Okuma ve taslak veya dal yetkili uzman">
          {(p) => (
            <select {...p} value={id} onChange={(e) => pick(e.target.value)}>
              <option value="">Uzman seçin</option>
              {agents
                .filter(
                  (a) =>
                    a.status === "active" &&
                    a.permissions.includes("oku") &&
                    (a.permissions.includes("taslak") || a.permissions.includes("dal")),
                )
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          )}
        </Field>
        <Field
          label="Görev"
          hint="Yalnız kayıtlı sürümün seçili dosyası (en fazla 6500 karakter) ve talimat görev girdisine eklenir."
        >
          {(p) => <textarea {...p} maxLength={1000} value={note} onChange={(e) => ask(e.target.value)} />}
        </Field>
        <Button
          disabled={dirty || !id || !note.trim() || action.busy || file.content.length > 6500}
          onClick={() =>
            void action.run(async () => {
              const task = await api<{ id: string }>("POST", path + "/task", { version, index, id, note });
              navigate(linkTo(project.id, "gorevler", task.id));
            })
          }
        >
          Dosyayla görev başlat
        </Button>
      </details>
    </>
  );
}
