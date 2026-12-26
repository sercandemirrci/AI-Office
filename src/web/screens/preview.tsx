import { useEffect, useMemo, useRef, useState } from "react";

// Teslim devam ederken son bloğun kapanışı henüz gelmemiş olabilir.
export function pageOf(text: string) {
  const blocks = [...text.matchAll(/^~~~dosya +([^\r\n]+)\r?\n([\s\S]*?)(?=^~~~\s*$|^~~~dosya |(?![\s\S]))/gm)];
  const html =
    blocks.find((part) => /(?:^|\/)index\.html?$/i.test(part[1]!)) ?? blocks.find((part) => /\.html?$/i.test(part[1]!));
  const styles = blocks
    .filter((part) => /\.css$/i.test(part[1]!))
    .map((part) => part[2])
    .join("\n");
  const standalone = text.match(/```html\s*\n([\s\S]*?)(?:```|$)/i)?.[1];
  const source =
    html?.[2] ??
    standalone ??
    (/^\s*<(?:!doctype html|html|body|style|main|div|section|header|h1)\b/i.test(text) ? text : "");
  return source ? { source, styles } : null;
}

const tags = new Set(
  (
    "main header footer nav aside article section div span p a strong em b i small sub sup s u mark pre code blockquote " +
    "br hr h1 h2 h3 h4 h5 h6 ul ol li dl dt dd figure figcaption table caption thead tbody tfoot th tr td details summary " +
    "form fieldset legend label button select option input textarea progress img style"
  ).split(" "),
);
const attributes = new Set(
  "id class style title lang dir alt width height colspan rowspan placeholder checked selected value type".split(" "),
);

// Normal kaynak başvurularını çizimden önce kaldır. Çerçevenin CSP'si
// kaçışla veya dolaylı yazılan kaynakları da ağ katmanında engeller.
const localStyle = (css: string) =>
  css.replace(/@import\b[^;{}]*(?:;|$)/gi, "").replace(/\b(?:url|(?:-webkit-)?image-set)\s*\([^)]*\)/gi, "none");

// Yalnızca izinli HTML öğeleri kopyalanır. Bağlantı, olay işleyicisi, iç çerçeve,
// harici kaynak veya betik kopyalanmaz. Boş belgenin kendi CSP'si ve sandbox'ı da var.
function render(doc: Document, page: { source: string; styles: string }, editing: boolean, pictures: Record<string, string>) {
  const template = document.createElement("template");
  template.innerHTML = page.source;
  const fragment = doc.createDocumentFragment();
  let count = 0;
  function copy(from: Node, to: Node, depth: number) {
    if (depth > 80) return;
    for (const child of from.childNodes) {
      if (++count > 12000) return;
      if (child.nodeType === Node.TEXT_NODE) {
        to.appendChild(doc.createTextNode(child.textContent ?? ""));
        continue;
      }
      if (!(child instanceof HTMLElement) || !tags.has(child.localName)) continue;
      const target = doc.createElement(child.localName);
      for (const { name, value } of child.attributes) {
        if (
          attributes.has(name) ||
          (name === "src" && child.localName === "img" && /^data:image\/(?:png|gif|jpeg|webp);base64,/i.test(value))
        ) {
          target.setAttribute(name, name === "style" ? localStyle(value) : value);
        }
      }
      // Görevin ürettiği görsel, sayfada adıyla geçiyorsa gömülü kopyasıyla gösterilir.
      const local = child.localName === "img" ? pictures[child.getAttribute("src")?.split("/").at(-1) ?? ""] : undefined;
      if (local) target.setAttribute("src", local);
      target.inert = !editing;
      if (editing) target.tabIndex = -1;
      if (child.localName === "style") target.textContent = localStyle(child.textContent ?? "");
      else copy(child, target, depth + 1);
      to.appendChild(target);
    }
  }
  copy(template.content, fragment, 0);
  const style = doc.createElement("style");
  style.textContent = localStyle(page.styles);
  doc.body.replaceChildren(style, fragment);
}

export interface Target {
  selector: string;
  label: string;
  x: number;
  y: number;
}
export interface Picture {
  name: string;
  url: string;
}

// Çerçeve ağdan görsel yükleyemez. Yalnızca metinde adı geçen görseller okunup gömülür.
function usePictures(text: string, pictures: Picture[]) {
  const [loaded, setLoaded] = useState<Record<string, string>>({});
  const wanted = pictures.filter((item) => !loaded[item.name] && text.includes(item.name));
  const key = wanted.map((item) => item.url).join(" ");
  useEffect(() => {
    let active = true;
    for (const { name, url } of wanted) {
      void fetch(url).then((response) => (response.ok ? response.blob() : Promise.reject(new Error("okunamadı")))).then((blob) => {
        const reader = new FileReader();
        reader.onload = () => active && setLoaded((old) => ({ ...old, [name]: String(reader.result) }));
        reader.readAsDataURL(blob);
      }).catch(() => {});
    }
    return () => { active = false; };
  }, [key]);
  return loaded;
}

const none: Picture[] = [];
export function Preview({ text, inspect, pictures = none }: { text: string; inspect?: (target: Target) => void; pictures?: Picture[] }) {
  const embedded = usePictures(text, pictures);
  const [report, update] = useState("");
  const editor = useRef(inspect);
  editor.current = inspect;
  const editing = !!inspect;
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(0);
  const page = useMemo(() => pageOf(text), [text]);
  useEffect(() => {
    if (!page || !ready) return;
    const handlers = new AbortController();
    let observer: ResizeObserver | undefined;
    const timer = setTimeout(() => {
      const doc = frame.current?.contentDocument;
      if (!doc?.body || doc.location.pathname !== "/api/preview-shell") return;
      render(doc, page, editing, embedded);
      const check = () => {
        const warnings = [];
        if (doc.documentElement.scrollWidth > doc.documentElement.clientWidth + 1) warnings.push("yatay taşma");
        if (!doc.querySelector("h1")) warnings.push("ana başlık eksik");
        if (doc.querySelector("img:not([alt])")) warnings.push("alternatif metin eksik");
        if ([...doc.querySelectorAll("button")].some((b) => !b.textContent?.trim())) warnings.push("etiketsiz düğme");
        const ids = [...doc.querySelectorAll("[id]")].map((e) => e.id);
        if (new Set(ids).size < ids.length) warnings.push("yinelenen kimlik");
        update(doc.documentElement.clientWidth + " px · " + (warnings.join(" · ") || "5 görünüm kontrolü geçti"));
      };
      observer = new ResizeObserver(check);
      observer.observe(doc.documentElement);
      check();
      if (!editing) return;
      const opts = { capture: true, signal: handlers.signal };
      doc.addEventListener("click", (e) => e.preventDefault(), opts);
      doc.addEventListener("submit", (e) => e.preventDefault(), opts);
      let start: { el: HTMLElement; x: number; y: number } | null = null;
      doc.addEventListener(
        "pointerdown",
        (e) => {
          const el = e.target as HTMLElement;
          if (e.button !== 0 || !el || el === doc.body || !doc.body.contains(el)) return;
          e.preventDefault();
          if (el.isContentEditable || !el.localName) return;
          start = { el, x: e.clientX, y: e.clientY };
          el.setPointerCapture(e.pointerId);
          el.style.outline = "2px dashed #18ad94";
        },
        opts,
      );
      doc.addEventListener(
        "pointermove",
        (e) => {
          if (start) start.el.style.translate = e.clientX - start.x + "px " + (e.clientY - start.y) + "px";
        },
        opts,
      );
      doc.addEventListener(
        "pointerup",
        (e) => {
          if (!start) return;
          const { el, x, y } = start;
          start = null;
          const parts: string[] = [];
          for (let cur: HTMLElement | null = el; cur && cur !== doc.body; cur = cur.parentElement) {
            const name = cur.localName;
            const siblings = [...cur.parentElement!.children].filter((other) => other.localName === name);
            parts.unshift(name + ":nth-of-type(" + (siblings.indexOf(cur) + 1) + ")");
          }
          el.style.translate = "";
          const css = doc.defaultView!.getComputedStyle(el);
          const offset = (v: string) => Number.parseFloat(v) || 0;
          const [left, top] = css.translate.split(" ");
          editor.current?.({
            selector: parts.join(" > "),
            label: el.localName + " · " + (el.textContent ?? "").trim().slice(0, 60),
            x: Math.round(e.clientX - x + offset(left)),
            y: Math.round(e.clientY - y + offset(top)),
          });
        },
        opts,
      );
    }, 120);
    return () => {
      clearTimeout(timer);
      handlers.abort();
      observer?.disconnect();
    };
  }, [page, ready, editing, embedded]);
  return page ? (
    <>
      <iframe
        ref={frame}
        sandbox="allow-same-origin"
        title="Arayüz önizlemesi"
        src="/api/preview-shell"
        onLoad={() => setReady((value) => value + 1)}
      />
      <p className="hint">{report}</p>
      <p className="hint">Yalıtılmış HTML ve CSS görünümü. Betikler, dış kaynaklar ve bağlantılar kapalı.</p>
    </>
  ) : (
    <pre className="draft-text">{text}</pre>
  );
}
