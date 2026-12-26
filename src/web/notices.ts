import { useEffect, useRef } from "react";
import type { Notice, Notifications } from "../server/schedule/notifications.ts";
import { noticeLabels } from "./labels.ts";
import { useLive } from "./live.tsx";
import { linkTo } from "./route.ts";

export type NoticeList = ReturnType<Notifications["list"]>;

export function noticeLink(notice: Notice, projectId: string): string {
  const project = notice.projectId ?? projectId;
  if (notice.kind === "onay") return linkTo(project, "onaylar");
  if (notice.kind === "kota" || notice.kind === "kota_acik" || notice.kind === "ucret") return linkTo(project, "kullanim");
  return notice.taskId ? linkTo(project, "gorevler", notice.taskId) : linkTo(project, "zamanlama");
}

const key = "ai-office-bildirim";
export const desktopState = (): "yok" | "engelli" | "acik" | "kapali" => {
  if (!("Notification" in window)) return "yok";
  if (Notification.permission === "denied") return "engelli";
  return Notification.permission === "granted" && localStorage.getItem(key) === "acik" ? "acik" : "kapali";
};
export async function setDesktop(on: boolean): Promise<void> {
  if (on && (await Notification.requestPermission()) !== "granted") return;
  localStorage.setItem(key, on ? "acik" : "kapali");
}

// Panel açıldıktan sonra gelen bildirimleri duyurur. Windows bildirimi yalnızca panel önde değilken gösterilir.
export function useNoticeAlerts(list: NoticeList | undefined, projectId: string) {
  const { announce } = useLive();
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!list) return;
    const newest = list.items[0]?.id ?? 0;
    const since = last.current;
    last.current = newest;
    if (since === null) return;
    const fresh = list.items.filter((item) => item.id > since && !item.read);
    if (fresh.length === 0) return;
    announce(fresh.length === 1 ? `Yeni bildirim: ${noticeLabels[fresh[0]!.kind]}. ${fresh[0]!.subject}` : `${fresh.length} yeni bildirim var.`);
    if (document.hasFocus() || desktopState() !== "acik") return;
    // Bildirim kilit ekranında görünebilir. Görev metni yazılmaz.
    for (const item of fresh.slice(0, 3)) {
      const popup = new Notification(noticeLabels[item.kind], { body: "Ayrıntı AI Office panelinde.", tag: `ai-office-${item.id}` });
      popup.onclick = () => {
        window.focus();
        location.hash = noticeLink(item, projectId);
        popup.close();
      };
    }
  }, [list, projectId, announce]);
}
