import { useEffect, useId, useLayoutEffect, useRef, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { statusLabels, type WorkStatus } from "./labels.ts";
import type { Loaded } from "./live.tsx";

export function Button({ tone = "plain", ...props }: React.ComponentPropsWithRef<"button"> & { tone?: "plain" | "primary" | "danger" }) {
  return <button type="button" data-tone={tone} {...props} />;
}

// Etiketi ve ipucunu alana bağlar.
export function Field({ label, hint, children }: { label: string; hint?: string; children: (props: { id: string; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, "aria-describedby": hint ? `${id}-ipucu` : undefined })}
      {hint && <p className="hint" id={`${id}-ipucu`}>{hint}</p>}
    </div>
  );
}

export function Check({ checked, onChange, children, disabled }: { checked: boolean; onChange(value: boolean): void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export function Status({ value }: { value: WorkStatus }) {
  return <span className="status" data-status={value}>{statusLabels[value]}</span>;
}

// Biten adım sayısı. Aynı bilgi yanında metin olarak da yazar.
export function Progress({ done, total, live }: { done: number; total: number; live: boolean }) {
  return <span className="progress" data-live={live} style={{ "--done": total > 0 ? done / total : 0 } as CSSProperties} aria-hidden="true" />;
}

export function Problem({ text }: { text: string | null }) {
  return text ? <p className="problem" role="alert">{text}</p> : null;
}

let visited = false;

// Ekran değişince odak yeni başlığa taşınır, böylece klavye ve ekran okuyucu yeni içerikten devam eder.
export function Heading({ children, actions }: { children: string; actions?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${children} · AI Office`;
  }, [children]);
  useEffect(() => {
    // Üstteki proje listesinde ok tuşuyla gezerken odak listede kalır.
    if (visited && !(document.activeElement instanceof HTMLSelectElement)) heading.current?.focus();
    visited = true;
  }, []);
  return (
    <div className="heading">
      <h1 ref={heading} tabIndex={-1}>{children}</h1>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

// Odak ilk form alanına gider. Yerleşik dialog öğesi odağı içeride tutar, Escape ile kapanır ve odağı geri verir.
export function Dialog({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  // Kapanış, öğe sayfadan kalkmadan önce çalışmalıdır. Yoksa odak açan düğmeye dönmez.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    element.querySelector<HTMLElement>("input, select, textarea")?.focus();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby={id} onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="dialog-head">
        <h2 id={id}>{title}</h2>
        <Button onClick={onClose}>Kapat</Button>
      </div>
      {children}
    </dialog>
  );
}

// Yalnız ileti alanlarında kullanılır. Düğme kilitliyken tur veya görev başlatılamaz.
export function sendOnEnter(event: React.KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey ||
      event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.defaultPrevented) return;
  event.preventDefault();
  const field = event.currentTarget;
  if (event.repeat || !field.value.trim()) return;
  const button = field.form?.querySelector<HTMLButtonElement>('button[type="submit"]:enabled');
  if (button) field.form!.requestSubmit(button);
}

export function Form({ onSubmit, children, className }: { onSubmit(): void; children: ReactNode; className?: string }) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return <form className={className} onSubmit={submit}>{children}</form>;
}

// Okuma, hata ve boş durumlarını tek yerde gösterir.
export function Loading<T>({ source, children }: { source: Loaded<T>; children: (data: T) => ReactNode }) {
  return (
    <>
      <Problem text={source.error} />
      {source.data === undefined ? source.error === null && <p className="hint">Yükleniyor…</p> : children(source.data)}
    </>
  );
}
