import { useState } from "react";
import { Button, Field, Problem } from "../ui.tsx";
import { useAction } from "../live.tsx";
import { useOffice } from "../context.ts";
import { Preview, pageOf, type Picture, type Target } from "./preview.tsx";
import { Compare } from "./tools.tsx";
import { Terminal } from "./instruments.tsx";
import { safePath } from "./exports.ts";
import { linkTo, navigate } from "../route.ts";
import { api, projectPath } from "../api.ts";

function partsOf(text: string) {
  const parts = [...text.matchAll(/^~~~dosya +([^\r\n]+)\r?\n([\s\S]*?)(?=^~~~[ \t]*\r?$|^~~~dosya |(?![\s\S]))/gm)];
  if (!parts.length) return [{ path: pageOf(text) ? "index.html" : "rapor.txt", content: text, start: 0 }];
  return parts.map((m) => ({ path: m[1], content: m[2], start: m.index + m[0].length - m[2].length }));
}

export function Studio({
  text,
  edit,
  editing,
  busy,
  annotate,
  pictures,
}: {
  pictures?: Picture[];
  text: string;
  edit: (s: string) => void;
  editing: boolean;
  busy: boolean;
  annotate: (s: string) => void;
}) {
  const { project } = useOffice();
  const [file, pick] = useState(-1);
  const [size, resize] = useState("fit");
  const [interactive, inspect] = useState(false);
  const [target, select] = useState<Target | null>(null);
  const [color, paint] = useState("#147869");
  const [history, remember] = useState<string[]>([]);
  const [version, compare] = useState(0);
  const action = useAction();
  const files = partsOf(text);
  const active = files[file];
  const page = pageOf(text);
  const html = files.find((f) => /(^|\/)index\.html?$/i.test(f.path)) ?? files.find((f) => /\.html?$/i.test(f.path));
  const update = (s: string) =>
    edit(
      active
        ? text.slice(0, active.start) +
            s +
            (s && !s.endsWith("\n") && text.slice(active.start + active.content.length).startsWith("~~~") ? "\n" : "") +
            text.slice(active.start + active.content.length)
        : s,
    );
  function style(el: Target, rule: string) {
    if (!html || !page) return;
    const index = html.start + html.content.indexOf(page.source);
    if (index < html.start) return;
    const end = index + page.source.length;
    const insert = page.source.search(/<\/body\s*>|<\/html\s*>/i);
    const pos = insert < 0 ? end : index + insert;
    const addition = "<style>" + el.selector + "{" + rule + " !important}</style>";
    edit(text.slice(0, pos) + addition + text.slice(pos));
  }
  function aim(el: Target) {
    select(el);
    if (el.x || el.y) style(el, "translate:" + el.x + "px " + el.y + "px");
  }
  const exportDraft = () =>
    void action.run(async () => {
      const path = projectPath(project.id, "/studio");
      const versions = await api<{ version: number }[]>("GET", path);
      if (files.some((f) => !safePath(f.path))) throw Error("Dosya yollarını düzenleyin.");
      await api("POST", path, {
        version: versions[0]?.version ?? 0,
        message: "Görevden · " + files[0].path.slice(0, 90),
        files: files.map(({ path, content }) => ({ path, content })),
      });
      navigate(linkTo(project.id, "araclar"));
    }, "Görev dosyaları yeni sürüm olarak kaydedildi.");
  return (
    <>
      <div className="actions work-tools">
        {[
          ["fit", "Alana sığdır"],
          ["desktop", "Masaüstü"],
          ["tablet", "Tablet"],
          ["phone", "Telefon görünümü"],
        ].map(([key, label]) => (
          <Button key={key} aria-pressed={size === key} onClick={() => resize(key)}>
            {label}
          </Button>
        ))}
        {page && (
          <Button
            aria-pressed={interactive}
            onClick={() => {
              inspect(!interactive);
              select(null);
              if (!editing) edit(text);
            }}
          >
            Öğe seç ve taşı
          </Button>
        )}
      </div>
      {interactive && page && (
        <div className="lab">
          <p className="hint">
            Önizlemede bir öğeye tıkla veya sürükle. Görsel değişiklikler taslağa CSS olarak eklenir.
          </p>
          {target && (
            <div className="actions">
              <b>{target.label}</b>
              <input type="color" aria-label="Öğe rengi" value={color} onChange={(e) => paint(e.target.value)} />
              <Button onClick={() => style(target, "color:" + color)}>Metne uygula</Button>
              <Button onClick={() => style(target, "background-color:" + color)}>Zemine uygula</Button>
              <Button
                onClick={() => annotate("Seçilen öğe (" + target.selector + ", " + target.label + ") için isteğim · ")}
              >
                Revizyona ekle
              </Button>
            </div>
          )}
        </div>
      )}
      <div className="draft-layout" data-editing={editing}>
        {editing && (
          <div>
            {text.includes("~~~dosya ") && (
              <Field label="Çalışma dosyası">
                {(p) => (
                  <select {...p} value={active ? file : -1} onChange={(e) => pick(Number(e.target.value))}>
                    <option value={-1}>Tüm teslim</option>
                    {files.map((f, i) => (
                      <option key={i} value={i}>
                        {f.path}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            <Field label="Taslak kaynağı" hint="Düzenlerken gelen yanıt metninin üzerine yazılmaz.">
              {(p) => (
                <textarea
                  {...p}
                  spellCheck={false}
                  value={active?.content ?? text}
                  disabled={busy}
                  onChange={(e) => update(e.target.value)}
                />
              )}
            </Field>
          </div>
        )}
        <div className="draft-view" data-size={size} data-mobile={size === "phone"}>
          <Preview pictures={pictures} text={text} inspect={interactive && editing ? aim : undefined} />
        </div>
      </div>
      <details className="lab">
        <summary>Canlı stüdyo · sürümler ve karşılaştırma</summary>
        <p className="hint">
          Anlık kayıtlar bu adım açıkken korunur. Araçlara kaydetmek, dosyaları projenin yeni sürümü yapar. Önceki
          sürümleri geri alabilirsiniz.
        </p>
        <div className="actions">
          <Button
            disabled={history.length >= 12}
            onClick={() => {
              remember([...history, text]);
              compare(history.length);
            }}
          >
            Anlık kayıt al
          </Button>
          <Button disabled={action.busy || project.status !== "active"} onClick={exportDraft}>
            Araçlara yeni sürüm kaydet
          </Button>
          {history.length > 0 && (
            <>
              <select aria-label="Anlık kayıt" value={version} onChange={(e) => compare(+e.target.value)}>
                {history.map((_, i) => (
                  <option key={i} value={i}>
                    Kayıt {i + 1}
                  </option>
                ))}
              </select>
              <Button
                onClick={() => {
                  edit(history[version]);
                  select(null);
                }}
              >
                Kaydı geri al
              </Button>
            </>
          )}
        </div>
        {history.length > 0 && <Compare left={partsOf(history[version])} right={files} />}
        <Problem text={action.error} />
      </details>
      <Terminal files={files} file={active ?? files[0]} />
    </>
  );
}
