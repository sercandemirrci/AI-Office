import { useState } from "react";
import { api } from "../api.ts";
import { useOffice } from "../context.ts";
import { formatTime, noticeLabels } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { desktopState, noticeLink, setDesktop, type NoticeList } from "../notices.ts";
import { Button, Check, Heading, Loading, Problem } from "../ui.tsx";

const desktopHelp = {
  yok: "Bu tarayıcı Windows bildirimi gösteremiyor.",
  engelli: "Tarayıcı bu adresin bildirimlerini engelliyor. İzni adres çubuğundaki site ayarlarından açabilirsin.",
  acik: "Panel tarayıcıda açık kalmalıdır. Bildirimde görev metni yer almaz.",
  kapali: "Panel tarayıcıda açık kalmalıdır. Bildirimde görev metni yer almaz.",
};

export function NotificationsScreen() {
  const { project, projects } = useOffice();
  const notices = useData<NoticeList>("/api/notifications");
  const [desktop, setState] = useState(desktopState);
  const action = useAction();
  const markRead = (body: { id: number } | { through: number }) => api("POST", "/api/notifications/read", body);
  const newest = notices.data?.items[0]?.id;

  return (
    <>
      <Heading actions={Boolean(notices.data?.unread) && newest !== undefined && (
        <Button disabled={action.busy} onClick={() => void action.run(() => markRead({ through: newest }), "Bütün bildirimler okundu sayıldı.")}>Tümünü okundu say</Button>
      )}>Bildirimler</Heading>
      <div>
        <Check checked={desktop === "acik"} disabled={desktop === "yok" || desktop === "engelli"}
          onChange={(on) => void setDesktop(on).then(() => setState(desktopState()))}>Panel önde değilken Windows bildirimi göster</Check>
        <p className="hint">{desktopHelp[desktop]}</p>
      </div>
      <Problem text={action.error} />
      <Loading source={notices}>
        {({ items }) => items.length === 0 ? <p className="hint">Henüz bildirim yok.</p> : (
          <ul className="rows notices">
            {items.map((item) => (
              <li key={item.id} data-read={item.read}>
                <div>
                  <p>
                    <strong>{noticeLabels[item.kind]}</strong>{!item.read && <span className="new">Yeni</span>}
                  </p>
                  <p><a href={noticeLink(item, project.id)} onClick={() => { if (!item.read) void action.run(() => markRead({ id: item.id })); }}>{item.subject}</a></p>
                  {item.text && <p>{item.text}</p>}
                  <p className="hint">{item.projectId && `${projects.find((entry) => entry.id === item.projectId)?.name} · `}{formatTime(item.createdAt)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Loading>
    </>
  );
}
