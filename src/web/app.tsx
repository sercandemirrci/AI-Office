import {Director,Versions} from "./screens/management.tsx";
import {ResearchDesk} from "./screens/research.tsx";
import { Tools } from "./screens/tools.tsx";
import { Meetings } from "./screens/meetings.tsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Approval } from "../server/approvals/approvals.ts";
import type { Agent, Department } from "../server/office/agents.ts";
import type { Project } from "../server/projects/projects.ts";
import type { Provider } from "../server/providers/policy.ts";
import type { Activity, Delivery } from "../server/tasks/report.ts";
import { api, ApiError, projectPath, type Session } from "./api.ts";
import { ScreenBoundary } from "./boundary.tsx";
import { OfficeContext, type Office } from "./context.ts";
import { useReflection, useRoomLights } from "./effects.tsx";
import { LoginNeeded } from "./gate.tsx";
import { Icon, Mark } from "./icons.tsx";
import { managerId, providerLabels } from "./labels.ts";
import { useChoice, useMedia } from "./office3d/support.ts";
import { useAction, useData, useLive } from "./live.tsx";
import { useNoticeAlerts, type NoticeList } from "./notices.ts";
import { linkTo, menu, navigate, screens, useRoute, type Screen } from "./route.ts";
import { Agents } from "./screens/agents.tsx";
import { Approvals } from "./screens/approvals.tsx";
import { Archive } from "./screens/archive.tsx";
import { Chat, QuickChat } from "./screens/chat.tsx";
import { MemoryScreen } from "./screens/memory.tsx";
import { NotificationsScreen } from "./screens/notifications.tsx";
import { OfficeFloor } from "./screens/office.tsx";
import { Overview } from "./screens/overview.tsx";
import { Projects } from "./screens/projects.tsx";
import { Schedules } from "./screens/schedules.tsx";
import { Settings } from "./screens/settings.tsx";
import { NewTask, TaskPage, Tasks } from "./screens/tasks.tsx";
import { Usage } from "./screens/usage.tsx";
import { isWorking, useDesks } from "./staff.tsx";
import { Button, Heading, Problem } from "./ui.tsx";

export interface QueueState {
  stopped: boolean;
  slots: { provider: Provider; runId: string; closing: boolean }[];
  pauses: { provider: Provider; kind: "quota" | "connection" | "paid"; reason: string; retryAt: number | null }[];
}

function CurrentScreen({ screen, id }: { screen: Screen; id: string | null }) {
  switch (screen) {
    case "ceo":return <Director/>;
    case "surumler":return <Versions/>;
    case "arastirma":return <ResearchDesk/>;
    case "genel": return <Overview />;
    case "ofis": return <OfficeFloor agentId={id} />;
    case "gorevler": return id ? <TaskPage key={id} id={id} /> : <Tasks />;
    case "zamanlama": return <Schedules />;
    case "araclar": return <Tools/>;
    case "toplantilar": return <Meetings key={id} id={id}/>;
    case "gorusme": return <Chat agentId={id} />;
    case "ajanlar": return <Agents id={id} />;
    case "projeler": return <Projects />;
    case "hafiza": return <MemoryScreen />;
    case "arsiv": return <Archive />;
    case "onaylar": return <Approvals />;
    case "bildirimler": return <NotificationsScreen />;
    case "kullanim": return <Usage />;
    case "ayarlar": return <Settings />;
  }
}

export function App({ session }: { session: Session }) {
  const route = useRoute();
  const live = useLive();
  const main = useRef<HTMLElement>(null);
  const narrow = useMedia("(max-width: 60rem)");
  const [sidebar, setSidebar] = useChoice("ai-office-menu", ["acik", "kapali"] as const, () => "acik");
  const [drawer, setDrawer] = useState(false);
  const expanded = narrow ? drawer : sidebar === "acik";
  const menuButton = useRef<HTMLButtonElement>(null);
  const openLabel = "Kenar çubuğunu göster";
  const closeLabel = "Kenar çubuğunu gizle";
  const [chatAgent, selectChatAgent] = useState(managerId);
  useEffect(() => {
    setDrawer(false);
    if (route.screen === "gorusme" || route.screen === "ajanlar" || route.screen === "ofis") {
      if (route.id || route.screen === "gorusme") selectChatAgent(route.id ?? managerId);
    }
  }, [route]);
  useEffect(() => {
    if (!narrow || !drawer) return;
    document.querySelector<HTMLElement>("#sidebar a[aria-current]")?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawer(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [drawer, narrow]);
  const projects = useData<Project[]>("/api/projects");
  const agents = useData<Agent[]>("/api/agents");
  const departments = useData<Department[]>("/api/departments");
  const queue = useData<QueueState>("/api/queue");
  const approvals = useData<Approval[]>("/api/approvals");
  const notices = useData<NoticeList>("/api/notifications");
  const activity = useData<Activity[]>("/api/activity");
  const deliveries = useData<Delivery[]>("/api/deliveries");
  const staff = useMemo(() => agents.data?.filter((agent) => agent.status !== "archived"), [agents.data]);
  const desks = useDesks(staff, activity.data, deliveries.data);
  useRoomLights(desks.filter(isWorking).map((desk) => desk.agent.departmentId));
  useReflection();
  useNoticeAlerts(notices.data, route.projectId);
  const stop = useAction();
  const [newTask, setNewTask] = useState<{ agentId?: string } | null>(null);
  const project = projects.data?.find((item) => item.id === route.projectId);
  const pending = approvals.data?.filter((item) => item.status === "pending").length ?? 0;
  const counts: Partial<Record<Screen, { value: number; text: string }>> = {
    onaylar: { value: pending, text: "karar bekliyor" }, bildirimler: { value: notices.data?.unread ?? 0, text: "okunmamış bildirim" },
  };
  const openTask = useCallback((agentId?: string) => setNewTask({ agentId }), []);
  const closeTask = useCallback(() => setNewTask(null), []);

  // Yeni açılan proje eldeki listede henüz olmayabilir. Yalnızca sunucu da bulamazsa Genel projesine dönülür.
  const missing = projects.data !== undefined && !project;
  const { refresh } = live;
  useEffect(() => {
    if (!missing) return;
    const request = new AbortController();
    api("GET", projectPath(route.projectId), undefined, request.signal).then(refresh, (error: unknown) => {
      if (error instanceof ApiError && error.status === 404) location.hash = linkTo("genel", "genel");
    });
    return () => request.abort();
  }, [missing, route.projectId, refresh]);

  const office = useMemo<Office | null>(() => {
    if (!project || !projects.data || !agents.data || !departments.data) return null;
    const names = new Map(agents.data.map((agent) => [agent.id, agent.name]));
    return {
      session, project, projects: projects.data, agents: agents.data, departments: departments.data, desks,
      agentName: (id) => names.get(id) ?? "Bilinmeyen ajan", openTask, selectChatAgent,
    };
  }, [session, project, projects.data, agents.data, departments.data, desks, openTask]);

  if (live.state === "closed") return <LoginNeeded />;
  const closing = queue.data?.slots.filter((slot) => slot.closing) ?? [];

  return (
    <div className="shell" data-mode={session.mode} data-menu={expanded}>
      <button type="button" className="skip" inert={narrow && drawer} onClick={() => main.current?.focus()}>İçeriğe geç</button>
      <header inert={narrow && drawer}>
        {(!expanded || narrow) && (
          <Button ref={menuButton} className="icon-button" title={openLabel} aria-label={openLabel} aria-expanded={expanded}
            aria-controls="sidebar" onClick={() => narrow ? setDrawer(true) : setSidebar("acik")}>
            <Icon name="kenar" />
          </Button>
        )}
        {(!expanded || narrow) && <span className="brand" data-live={live.state}><Mark />AI Office</span>}
        <span className="mode">{session.mode === "demo" ? "Demo: sahte veri, kota harcamaz" : "Gerçek mod"}</span>
        <label className="project-switch">
          <span className="project-label">Proje</span>
          <select value={route.projectId} onChange={(event) => navigate(linkTo(event.target.value, route.screen))}>
            {projects.data?.map((item) => <option key={item.id} value={item.id}>{item.name}{item.status === "archived" ? " (arşivde)" : ""}</option>)}
          </select>
        </label>
        <Button tone="primary" disabled={!office || project?.status !== "active"} onClick={() => openTask()}>Yeni görev</Button>
        {!queue.data?.stopped && (
          <Button tone="danger" disabled={stop.busy} onClick={() => void stop.run(() => api("POST", "/api/queue/stop"), "Tüm işlemler durduruldu.")}>
            Tüm işlemleri durdur
          </Button>
        )}
      </header>

      {narrow && drawer && <div className="drawer-shade" onClick={() => { setDrawer(false); menuButton.current?.focus(); }} />}
      <nav id="sidebar" aria-label="Ana ekranlar" aria-hidden={!expanded} inert={!expanded} onClick={(event) => {
        if ((event.target as Element).closest("a")) setDrawer(false);
      }}>
        <div className="sidebar-head">
          <span className="brand" data-live={live.state}><Mark />AI Office</span>
          <Button className="icon-button" aria-label={closeLabel} title={closeLabel} aria-controls="sidebar" aria-expanded={expanded}
            onClick={() => {
              if (narrow) setDrawer(false);
              else setSidebar("kapali");
              requestAnimationFrame(() => menuButton.current?.focus());
            }}><Icon name={narrow ? "kapat" : "kenar"} /></Button>
        </div>
        {menu.map((group) => (
          <div key={group.title} className="menu">
            <p id={`menu-${group.title}`}>{group.title}</p>
            <ul aria-labelledby={`menu-${group.title}`}>
              {group.items.map((screen) => {
                const count = counts[screen];
                return (
                  <li key={screen}>
                    <a href={linkTo(route.projectId, screen)} aria-current={route.screen === screen ? "page" : undefined}>
                      <Icon name={screen} />
                      <span>{screens[screen]}</span>
                      {count !== undefined && count.value > 0 && <span className="count" data-kind={screen} aria-label={`${count.value} ${count.text}`}>{count.value}</span>}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <main ref={main} tabIndex={-1} inert={narrow && drawer}>
        {live.state === "lost" && <p className="banner" data-tone="warn" role="status">Bağlantı koptu. Yeniden bağlanılıyor, gördüğün bilgiler güncel olmayabilir.</p>}
        {queue.data?.stopped && (
          <div className="banner" data-tone="stop">
            <p>
              <strong>Tüm işlemler durduruldu.</strong>{" "}
              {closing.length > 0
                ? `${closing.map((slot) => providerLabels[slot.provider]).join(" ve ")} sürecinin kapanması bekleniyor.`
                : "Çalışan süreç kalmadı. Yeni görevler sırada bekler."}
            </p>
            <Button disabled={stop.busy} onClick={() => void stop.run(() => api("POST", "/api/queue/start"), "Kuyruk yeniden açıldı.")}>Kuyruğu yeniden aç</Button>
          </div>
        )}
        <Problem text={stop.error ?? projects.error ?? agents.error ?? departments.error ?? activity.error ?? deliveries.error} />
        {office
          ? (
            <OfficeContext value={office}>
              <ScreenBoundary key={`${route.projectId}/${route.screen}`}>
                <CurrentScreen screen={route.screen} id={route.id} />
              </ScreenBoundary>
              {newTask && <NewTask agentId={newTask.agentId} onClose={closeTask} />}
              {route.screen !== "gorusme" && (
                <QuickChat key={route.projectId} agentId={chatAgent} />
              )}
            </OfficeContext>
          )
          : <Heading>{screens[route.screen]}</Heading>}
      </main>
      <p className="visually-hidden" role="status">{live.message}</p>
    </div>
  );
}
