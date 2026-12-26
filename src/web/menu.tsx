import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "./ui.tsx";

export interface MenuItem { label: string; hint: string; disabled?: boolean; run(): void }

// Seçim yalnızca tıklama veya Enter ile uygulanır. Oklarla gezinmek bir şeyi değiştirmez.
export function Menu({ label, items, disabled }: { label: string; items: MenuItem[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const options = () => [...box.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) box.current?.querySelector("button")?.focus();
  };
  // Düğme dar ekranda satır başına kayabilir. Liste her genişlikte ekranın içinde tutulur.
  useLayoutEffect(() => {
    if (!open) return;
    const list = box.current!.querySelector<HTMLElement>("[role=menu]")!;
    const place = () => {
      list.style.translate = "none";
      const { left, right } = list.getBoundingClientRect();
      list.style.translate = `${Math.max(8 - left, 0) + Math.min(document.documentElement.clientWidth - 8 - right, 0)}px`;
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    options()[0]?.focus();
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const move = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") { event.preventDefault(); return close(); }
    if (event.key === "Tab") return setOpen(false);
    const list = options();
    const now = list.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: -1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    list.at(next % list.length)?.focus();
  };
  return (
    <div className="menu" ref={box}>
      <Button aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled} onClick={() => setOpen(!open)}>{label}<span aria-hidden="true" className="menu-arrow" /></Button>
      {open && (
        <div role="menu" id={id} aria-label={label} onKeyDown={move}>
          {items.map((item) => (
            <button key={item.label} type="button" role="menuitem" tabIndex={-1} aria-disabled={item.disabled || undefined}
              onClick={() => { if (item.disabled) return; close(); item.run(); }}>
              <strong>{item.label}</strong><span>{item.hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
