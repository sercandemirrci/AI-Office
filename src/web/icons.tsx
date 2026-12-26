import type { ReactNode } from "react";
import type { Screen } from "./route.ts";

// Menü simgeleri. Hepsi aynı çizgi kalınlığında, 20 birimlik karede çizilir.
type IconName = Screen | "kenar" | "gizle" | "kapat" | "genislet" | "gonder" | "sil";
const shapes: Record<IconName, ReactNode> = {
  ceo:<><path d="M2 17h16M4 14v-3m6 3V8m6 6V4M3 7l6-4 3 1 5-3"/></>,
  surumler:<><circle cx="5" cy="4" r="2"/><circle cx="15" cy="5" r="2"/><circle cx="5" cy="16" r="2"/><path d="M5 6v8m10-7c0 7-10 2-10 7"/></>,
  arastirma:<><circle cx="8" cy="8" r="6"/><path d="M12.5 12.5 18 18M2 8h12M8 2q-5 6 0 12M8 2q5 6 0 12"/></>,
  sil: <path d="M3 5h14M8 5V3h4v2M5 5l1 12h8l1-12M8.5 8v6m3-6v6" />,
  kenar: <><rect x="2" y="3" width="16" height="14" rx="2" /><path d="M7.5 3v14" /></>,
  gizle: <path d="M4 14h12" />,
  kapat: <path d="m5 5 10 10M15 5 5 15" />,
  genislet: <path d="M11 3h6v6M17 3l-6 6M3 11v6h6M3 17l6-6" />,
  gonder: <path d="m2 3 16 7-16 7 3-7zm3 7h13" />,
  genel: <><rect x="2.75" y="2.75" width="8" height="6" rx="1.6" /><rect x="13.25" y="2.75" width="4" height="6" rx="1.4" /><rect x="2.75" y="11.25" width="4" height="6" rx="1.4" /><rect x="9.25" y="11.25" width="8" height="6" rx="1.6" /></>,
  ofis: <><path d="M10 2.6 17 6.5v7L10 17.4 3 13.5v-7z" /><path d="m3 6.5 7 3.9 7-3.9M10 10.4v7" /></>,
  gorevler: <><rect x="2.75" y="3" width="4" height="14" rx="1.4" /><rect x="8" y="3" width="4" height="9" rx="1.4" /><rect x="13.25" y="3" width="4" height="11.5" rx="1.4" /></>,
  zamanlama: <><circle cx="10" cy="10" r="7.2" /><path d="M10 5.8V10l2.9 1.9" /></>,
  araclar: <><rect x="2" y="3" width="16" height="14" rx="3"/><path d="m5 7 3 3-3 3m5 0h4"/></>,
  toplantilar: <><ellipse cx="10" cy="11" rx="8" ry="4"/><circle cx="10" cy="3" r="1.5"/><path d="M4 14v3m12-3v3M2 5h3m10 0h3"/></>,
  gorusme: <><path d="M12.6 3H4.9A2.1 2.1 0 0 0 2.8 5.1v4.2a2.1 2.1 0 0 0 2.1 2.1v2.5l2.9-2.5h4.8a2.1 2.1 0 0 0 2.1-2.1V5.1A2.1 2.1 0 0 0 12.6 3z" /><path d="M17.2 8.3v4.6a2 2 0 0 1-2 2v2.3l-2.6-2.3h-2" /></>,
  ajanlar: <><circle cx="7.6" cy="6.7" r="3" /><path d="M2.4 16.6c.3-3.1 2.3-4.9 5.2-4.9s4.9 1.8 5.2 4.9" /><path d="M12.9 4.1a2.7 2.7 0 0 1 0 5.2M14.6 12c1.8.6 2.8 2.2 3 4.6" /></>,
  projeler: <><path d="M2.8 5.4c0-.9.7-1.6 1.6-1.6h3.4l1.8 2h6c.9 0 1.6.7 1.6 1.6v7.2c0 .9-.7 1.6-1.6 1.6H4.4c-.9 0-1.6-.7-1.6-1.6z" /><path d="M2.8 8.8h14.4" /></>,
  hafiza: <><path d="m10 2.8 7.2 3.6L10 10 2.8 6.4z" /><path d="m2.8 10 7.2 3.6 7.2-3.6M2.8 13.6l7.2 3.6 7.2-3.6" /></>,
  arsiv: <><rect x="2.6" y="3.4" width="14.8" height="4" rx="1.2" /><path d="M4 7.4v7.4c0 .9.7 1.6 1.6 1.6h8.8c.9 0 1.6-.7 1.6-1.6V7.4M8 10.6h4" /></>,
  onaylar: <><path d="M10 2.6 16.4 5v4.6c0 3.7-2.6 6.4-6.4 7.8-3.8-1.4-6.4-4.1-6.4-7.8V5z" /><path d="m7.2 9.9 2 2 3.7-4" /></>,
  bildirimler: <><path d="M5 8.4a5 5 0 0 1 10 0c0 4.2 1.7 5.2 1.7 5.2H3.3S5 12.6 5 8.4z" /><path d="M8.3 16.3a1.9 1.9 0 0 0 3.4 0" /></>,
  kullanim: <><path d="M3.9 15.2a7.6 7.6 0 1 1 12.2 0" /><path d="m10 11.2 3.3-4" /><circle cx="10" cy="11.4" r="1.1" /></>,
  ayarlar: <><path d="M3 5.6h6.2M13.4 5.6H17M3 14.4h3.6M10.8 14.4H17" /><circle cx="11.3" cy="5.6" r="2.1" /><circle cx="8.7" cy="14.4" r="2.1" /></>,
};

export function Icon({ name }: { name: IconName }) {
  return <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">{shapes[name]}</svg>;
}

// Marka işareti: üstten bakılan cam oda. Ortasındaki ışık canlı bağlantıyı gösterir.
export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 28 28" aria-hidden="true">
      <path className="mark-glass" d="M14 2.5 24.5 8.5v11L14 25.5 3.5 19.5v-11z" />
      <path className="mark-line" d="M14 2.5 24.5 8.5v11L14 25.5 3.5 19.5v-11zM3.5 8.5 14 14.5l10.5-6M14 14.5v11" />
      <circle className="mark-light" cx="14" cy="14.5" r="2.6" />
    </svg>
  );
}
