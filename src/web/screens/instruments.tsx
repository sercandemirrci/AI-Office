import { useState } from "react";
import { Button, Field, Form, Problem } from "../ui.tsx";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { useAction } from "../live.tsx";
import type { SourceFile } from "../../server/projects/studio.ts";
import { documentFile, download, slides, table } from "./exports.ts";

export function Terminal({ files, file }: { files: SourceFile[]; file: SourceFile }) {
  const { project } = useOffice();
  const [cmd, set] = useState("yardım");
  const [log, show] = useState<string[]>([]);
  const action = useAction();
  async function run() {
    let result = "";
    switch (cmd.trim()) {
      case "liste":
        result = files.map((f) => f.path).join("\n");
        break;
      case "oku":
        result = file.content.slice(0, 5000);
        break;
      case "say":
        result = file.content.length + " karakter · " + file.content.split("\n").length + " satır";
        break;
      case "json":
        try {
          result = JSON.stringify(JSON.parse(file.content), null, 2).slice(0, 5000);
        } catch {
          result = "JSON geçersiz.";
        }
        break;
      case "test":
        result = (
          await api<{ output: string }>("POST", projectPath(project.id, "/studio/test"), { code: file.content })
        ).output;
        break;
      default:
        result =
          "liste · oku · say · json · test\nTest seçili kodu ağ ve dosya erişimsiz QuickJS içinde çalıştırır. Son ifade metin döndürmeli. Örnek: String(6*7)";
    }
    show((old) => [...old.slice(-8), "> " + cmd + " · " + file.path + "\n" + result]);
    set("");
  }
  return (
    <details className="lab">
      <summary>Yerel terminal</summary>
      <pre role="log" className="lab-console">
        {log.join("\n") || "yardım · liste · oku · say · json · test"}
      </pre>
      <Form onSubmit={() => void action.run(run)}>
        <div className="actions">
          <input
            aria-label="Yerel komut"
            value={cmd}
            onChange={(e) => set(e.target.value)}
            maxLength={20}
            placeholder="yardım"
          />
          <Button type="submit" disabled={action.busy}>
            Çalıştır
          </Button>
        </div>
        <Problem text={action.error} />
      </Form>
    </details>
  );
}

export function Documents({ text }: { text: string }) {
  const rows = table(text);
  const [col, pick] = useState(1);
  const series = rows
    .slice(1, 31)
    .map((row) => ({ name: row[0], value: Number(row[col]?.replace(",", ".")) }))
    .filter((x) => Number.isFinite(x.value));
  const max = Math.max(1, ...series.map((x) => Math.abs(x.value)));
  return (
    <>
      <div className="actions">
        <Button onClick={() => download("rapor.docx", documentFile(text, false))}>Word</Button>
        <Button onClick={() => download("veri.xlsx", documentFile(text, true))}>Excel</Button>
        <Button onClick={() => window.print()}>Yazdır / PDF</Button>
        <Button onClick={() => download("sunum.html", slides(text))}>Sunum indir</Button>
      </div>
      <p className="hint">
        Sunumda boş satır yeni slayt açar. CSV veya sekmeli tabloda ilk satır başlıktır. Excel için en fazla 2000 satır
        ve 26 sütun, grafikte ilk 30 satır kullanılır.
      </p>
      {rows[0]?.length > 1 && (
        <>
          <Field label="Grafik sütunu">
            {(p) => (
              <select {...p} value={col} onChange={(e) => pick(Number(e.target.value))}>
                {rows[0].slice(1).map((v, i) => (
                  <option key={i} value={i + 1}>
                    {v}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {series.map((v, i) => (
            <div key={i} className="bar">
              <span>{v.name}</span>
              <meter aria-label={v.name} min={0} max={max} value={Math.abs(v.value)} />
              <strong>{v.value}</strong>
            </div>
          ))}
        </>
      )}
      <pre className="print-sheet">{text}</pre>
    </>
  );
}

export function CanvasArt({ add }: { add: (f: SourceFile) => void }) {
  const [title, name] = useState("AI Office");
  const [color, paint] = useState("#16495a");
  const [seed, change] = useState(1);
  const canvas = document.createElement("canvas");
  canvas.width = 1000;
  canvas.height = 560;
  const ctx = canvas.getContext("2d")!;
  const bg = ctx.createLinearGradient(0, 0, 850, 450);
  bg.addColorStop(0, color);
  bg.addColorStop(1, "#07131e");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1000, 560);
  ctx.lineWidth = 2;
  for (let i = 0; i < 35; i++) {
    ctx.strokeStyle = "rgba(153,255,211," + (0.12 + (0.6 * i) / 35) + ")";
    ctx.beginPath();
    ctx.ellipse(
      740 + Math.sin(seed + i / 12) * 115,
      280,
      135 + i * 4,
      62 + i * 3,
      (seed + i / 25) * 1.6,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }
  ctx.fillStyle = "white";
  ctx.font = "bold 68px system-ui";
  ctx.fillText(title, 60, 302, 490);
  const image = canvas.toDataURL("image/png");
  return (
    <>
      <div className="actions">
        <input aria-label="Görsel başlığı" maxLength={40} value={title} onChange={(e) => name(e.target.value)} />
        <input type="color" aria-label="Görsel rengi" value={color} onChange={(e) => paint(e.target.value)} />
        <Button onClick={() => change(seed + 1)}>Yeni desen</Button>
        <Button
          onClick={() =>
            canvas.toBlob((b) => {
              if (b) void b.arrayBuffer().then((bytes) => download("kapak.png", new Uint8Array(bytes)));
            })
          }
        >
          PNG indir
        </Button>
        <Button
          onClick={() =>
            add({
              path: "kapak-" + Date.now() + ".html",
              content: '<img width="100%" alt="Kapak" src="' + image + '">',
            })
          }
        >
          Sayfaya dönüştür
        </Button>
      </div>
      <img className="cover" src={image} alt="Üretilen kapak" />
    </>
  );
}

export function Research({ add }: { add: (f: SourceFile) => void }) {
  const [q, search] = useState("");
  const [url, change] = useState("");
  const [text, edit] = useState("");
  return (
    <Form
      onSubmit={() => {
        const source = new URL(url);
        if (source.protocol === "https:" && !source.username && !source.password) {
          add({ path: "kaynaklar/" + Date.now() + ".md", content: "# " + q + "\n" + source.href + "\n\n" + text });
        }
      }}
    >
      <Field label="Araştırma konusu" hint="Bağlantıyı açınca yalnızca bu sorgu harici arama motoruna gider.">
        {(p) => <input {...p} value={q} onChange={(e) => search(e.target.value)} required />}
      </Field>
      {q.trim() && (
        <a target="_blank" rel="noopener noreferrer" href={"https://duckduckgo.com/?q=" + encodeURIComponent(q)}>
          Web’de ara ↗
        </a>
      )}
      <Field label="Kaynak bağlantısı">
        {(p) => (
          <input
            {...p}
            type="url"
            required
            pattern="https://[^@]+"
            value={url}
            onChange={(e) => change(e.target.value)}
          />
        )}
      </Field>
      <Field label="Araştırma notları">
        {(p) => <textarea {...p} rows={6} required value={text} onChange={(e) => edit(e.target.value)} />}
      </Field>
      <Button type="submit">Kaynak dosyası oluştur</Button>
    </Form>
  );
}
