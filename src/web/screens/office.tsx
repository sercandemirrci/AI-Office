import { WorldProgress } from "./management.tsx";
import { Assembly } from "./assembly.tsx";
import {assignDesks,gathering} from "../office3d/places.ts";
import type { Room } from "../../server/projects/rooms.ts";
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useWorld, WorldSettings } from "./world.tsx";
import type { TaskDetail, TaskListItem } from "../../server/tasks/report.ts";
import { projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { Icon } from "../icons.tsx";
import { firstLine, managerId, providerLabels } from "../labels.ts";
import { useData } from "../live.tsx";
import { roomName, rooms } from "../office3d/places.ts";
import type { Resident } from "../office3d/scene.tsx";
import { useChoice, useMedia, webglSupport } from "../office3d/support.ts";
import { linkTo } from "../route.ts";
import { Avatar, isWorking, type Desk } from "../staff.tsx";
import { useStill } from "../theme.ts";
import { Button, Heading, Problem } from "../ui.tsx";

// 3D kütüphane ve modeller yalnızca bu görünüm açılınca indirilir.
const Scene = lazy(() => import("../office3d/scene.tsx"));

function DeskButton({ desk, selected, onSelect }: { desk: Desk; selected: boolean; onSelect(): void }) {
  return (
    <button type="button" className="desk" data-status={desk.tone} aria-pressed={selected} onClick={onSelect}>
      <span className="desk-top" aria-hidden="true"><Avatar id={desk.agent.id} tone={desk.tone} /></span>
      <span className="desk-name">{desk.agent.name}</span>
      <span className="status desk-state">{desk.state}</span>
    </button>
  );
}

function AgentPanel({ desk, open, dismiss, follow, tracking }: { follow():void; tracking:boolean; desk: Desk; open: boolean; dismiss(minimize: boolean): void }) {
  const { project, projects, departments, openTask } = useOffice();
  const { agent } = desk;
  const work = desk.activity ?? desk.delivery;
  // Başka projedeki işin içeriği yalnızca o projeye geçince okunur.
  const here = work?.projectId === project.id;
  const task = useData<TaskDetail>(open && work && here ? projectPath(project.id, `/tasks/${work.taskId}`) : null);
  return (
    <>
      <div className="panel-bar">
        <span>Ajan ayrıntıları</span>
        <Button className="icon-button" title="Gizle" aria-label="Ajanı gizle" onClick={() => dismiss(true)}><Icon name="gizle" /></Button>
        <Button className="icon-button" title="Kapat" aria-label="Ajan penceresini kapat" onClick={() => dismiss(false)}><Icon name="kapat" /></Button>
      </div>
      <div className="panel-head">
        <Avatar key={agent.id} id={agent.id} tone={desk.tone} />
        <div><h2>{agent.name}</h2><p className="hint">{agent.expertise}</p></div>
      </div>
      <dl>
        <dt>Departman</dt><dd>{departments.find((item) => item.id === agent.departmentId)?.name}</dd>
        <dt>Sağlayıcı</dt><dd>{providerLabels[agent.provider]}</dd>
        <dt>Durum</dt><dd><span className="status" data-status={desk.tone}>{desk.state}</span></dd>
      </dl>
      <Problem text={task.error} />
      {work && (
        <p>
          <a href={linkTo(work.projectId, work.kind === "chat" ? "gorusme" : "gorevler", work.kind === "chat" ? agent.id : work.taskId)}>
            {here
              ? (work.kind === "chat" ? "Görüşmeyi aç" : task.data ? firstLine(task.data.request) : "Görevi aç")
              : `${projects.find((item) => item.id === work.projectId)?.name ?? "Başka"} projesindeki işi aç`}
          </a>
        </p>
      )}
      <div className="actions">
        <Button tone="primary" disabled={agent.status !== "active" || project.status !== "active"} onClick={() => openTask(agent.id)}>Görev ver</Button>
        <Button onClick={follow} aria-pressed={tracking}>{tracking?"Takibi bırak":"Takip et"}</Button>
        <a className="button" href={linkTo(project.id, "gorusme", agent.id)}>Görüş</a>
        <a className="button" href={linkTo(project.id, "ajanlar", agent.id)}>Düzenle</a>
      </div>
    </>
  );
}

function FloorPlan({ groups, selectedId, onSelect }: { groups: { id: string; name: string; desks: Desk[] }[]; selectedId: string | undefined; onSelect(id: string): void }) {
  return (
    <div className="floor">
      {groups.map((room) => (
        <section key={room.id} className="room" data-room={room.id} data-busy={room.desks.some(isWorking)} aria-label={room.name}>
          <h2>{room.name}</h2>
          {room.desks.length === 0 ? <p className="hint">Bu odada masa yok.</p> : (
            <ul>
              {room.desks.map((desk) => (
                <li key={desk.agent.id}><DeskButton desk={desk} selected={desk.agent.id === selectedId} onSelect={() => onSelect(desk.agent.id)} /></li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

// Sahne dosyaları açılamazsa veya çizim hata verirse ofis 2D görünümle sürer.
class SceneGuard extends Component<{ onLost(reason: string): void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onLost("3D ofis açılamadı.");
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

function useDark(): boolean {
  const system = useMedia("(prefers-color-scheme: dark)");
  const { theme } = document.documentElement.dataset;
  return theme === "koyu" || (theme !== "acik" && system);
}

// WebGL desteğini sınamak bile ana iş parçacığını bekletebilir. Önce menü
// değişikliğini çiz ve yeni seçimin geçişi bittiğinde sahneyi yükle.
export function OfficeFloor({ agentId }: { agentId: string | null }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(afterPaint); });
    function afterPaint() {
      const transitions = document.querySelector("#sidebar")?.getAnimations({ subtree: true })
        .filter((animation) => animation instanceof CSSTransition) ?? [];
      void Promise.allSettled(transitions.map((item) => item.finished)).then(() => {
        if (!cancelled) setReady(true);
      });
    }
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, []);
  return ready ? <FloorContent agentId={agentId} /> : (
    <div className="scene"><p className="scene-wait" role="status">Ofis hazırlanıyor…</p></div>
  );
}

function FloorContent({ agentId }: { agentId: string | null }) {
  const { project, departments, desks: everybody, selectChatAgent } = useOffice();
  const world=useWorld(useDark());
  const {layout,save,places}=world;
  const [assembly,call]=useState(false);
  const [skip,skipWalk]=useState(false);
  const [arrived,count]=useState(0);
  const team=everybody.filter(d=>d.agent.status==="active");
  const allPlaces=assignDesks(team.map(d=>d.agent));
  const [settings,showSettings]=useState(false);
  const [follow,track]=useState("");
  const tasks=useData<TaskListItem[]>(projectPath(project.id,"/tasks")).data??[];
  const sessions=useData<Room[]>(projectPath(project.id,"/rooms")).data;
  const meeting=new Set(sessions?.filter(s=>s.live).flatMap(s=>s.format==="İkili görüşme"?s.members:[...s.members,managerId]));
  const board = [tasks.filter(t=>t.status==="completed").length+" / "+tasks.length+" teslim",
    ...tasks.filter(t=>t.status==="running"||t.status==="reviewing").slice(0,3).map(t=>firstLine(t.request,20))];
  const desks=assembly?team:everybody.filter(d=>world.floor(d.agent.departmentId)===layout.level);
  function switchLevel(level:number){save({level}); track("");setPanel("closed");}
  function pick(id:string){
    const desk=everybody.find(d=>d.agent.id===id);
    if(desk) save({level:world.floor(desk.agent.departmentId)});
    select(id);
  }
  const [selectedId, setSelectedId] = useState(agentId);
  const [panel, setPanel] = useState<"open" | "hidden" | "closed">(agentId ? "open" : "closed");
  const picker = useRef<HTMLSelectElement>(null);
  const select = useCallback((id: string) => {
    track(""); setSelectedId(id);
    setPanel("open");
    selectChatAgent(id);
  }, [selectChatAgent]);
  useEffect(() => {
    if (agentId) pick(agentId);
  }, [agentId, select]);
  const close = useCallback(() => setPanel("closed"), []);
  useEffect(() => {
    if (panel !== "open") return;
    const outside = (event: MouseEvent) => {
      const target = event.target as Element;
      if (!target.closest(".panel, .desk, .tag, .agent-picker, .scene-view, dialog")) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
        close();
        picker.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("click", outside, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("click", outside, true);
      document.removeEventListener("keydown", escape);
    };
  }, [panel, close]);
  const [view, setView] = useChoice("ai-office-ofis", ["3d", "2d"] as const, () => (webglSupport() === "var" ? "3d" : "2d"));
  const [quality, setQuality] = useChoice("ai-office-kalite", ["yuksek", "dusuk"] as const, () => "yuksek");
  const [lost, setLost] = useState<string | null>(null);
  const reduced = useStill();
  const period = world.phase==="night" ? "aksam" : "gunduz";
  const fail = useCallback((reason: string) => setLost(reason), []);

  const selected = desks.find((desk) => desk.agent.id === selectedId);
  const open = !!selected && panel === "open";
  const dismiss = (minimize: boolean) => {
    setPanel(minimize ? "hidden" : "closed");
    picker.current?.focus({ preventScroll: true });
  };
  const groups = [
    { id: "mudur", name: "Genel Müdür odası", desks: desks.filter((desk) => desk.agent.id === managerId) },
    ...departments.filter((item) => item.status === "active")
      .map((item) => ({ id: item.id, name: item.name, desks: desks.filter((desk) => desk.agent.departmentId === item.id && desk.agent.id !== managerId) })),
  ];
  const working = desks.filter(isWorking).length;
  const summon=()=>{track("");close();skipWalk(false);count(0);call(true);};


  const people = useMemo(() => desks.flatMap((desk): Resident[] => {
    const index=team.findIndex(d=>d.agent.id===desk.agent.id);
    if(assembly&&index>=gathering.length)return [];
    const place = assembly?allPlaces.get(desk.agent.id)??allPlaces.values().next().value:places.get(desk.agent.id);
    return place === undefined ? [] : [{
      id: desk.agent.id, desk: place, name: desk.agent.name, state: desk.state, tone: desk.tone,
      present: desk.agent.status === "active",
      gatheringIndex:assembly?index:undefined,
      meeting: assembly || meeting.has(desk.agent.id), status: desk.activity?.status,
      delivery: desk.delivery ? { key: `${desk.delivery.taskId} ${desk.delivery.finishedAt}`, ok: desk.delivery.status === "completed" } : null,
    }];
  }), [desks, places]);
  const roomNames = useMemo(() => Object.fromEntries(rooms.map((room) => [room.id, roomName(room.id, departments)])), [departments]);
  const deskless = desks.length - people.length;

  const supported = webglSupport() !== "yok";
  const show3d = view === "3d" && supported && lost === null;
  const choose = (next: "3d" | "2d") => {
    setLost(null);
    setView(next);
  };

  return (
    <>
      <Heading actions={(
        <>
          <select className="agent-picker" ref={picker} aria-label="Ajan" disabled={assembly} value={open ? selected.agent.id : ""} onChange={(event) => pick(event.target.value)}>
            <option disabled value="">Ajan seç</option>
            {groups.filter((group) => group.desks.length > 0).map((group) => (
              <optgroup key={group.id} label={group.name}>
                {group.desks.map(({ agent, state }) => <option key={agent.id} value={agent.id}>{agent.name}, {state}</option>)}
              </optgroup>
            ))}
          </select>
          {!show3d&&!assembly&&<Button onClick={summon}>Görüşme odasında toplantı başlat</Button>}
          <Button onClick={()=>showSettings(true)}>Ofis düzeni</Button>
          {layout.floors.length>1&&<select aria-label="Kat" value={layout.level} onChange={e=>switchLevel(Number(e.target.value))}>
            {layout.floors.map((name,i)=><option key={i} value={i}>{name}</option>)}</select>}
          {show3d && (
            <span className="switch" role="group" aria-label="Görüntü kalitesi">
              <span className="switch-name" aria-hidden="true">Kalite</span>
              <Button aria-pressed={quality === "yuksek"} onClick={() => setQuality("yuksek")}>Yüksek</Button>
              <Button aria-pressed={quality === "dusuk"} onClick={() => setQuality("dusuk")}>Düşük</Button>
            </span>
          )}
          <span className="switch" role="group" aria-label="Görünüm">
            <Button aria-pressed={show3d} disabled={!supported} onClick={() => choose("3d")}>3D</Button>
            <Button aria-pressed={!show3d} onClick={() => choose("2d")}>2D</Button>
          </span>
        </>
      )}>Ofis</Heading>
      {settings&&<WorldSettings world={world} close={()=>showSettings(false)}/>}
      {follow&&<Button onClick={()=>track("")}>Takibi bitir · {desks.find(d=>d.agent.id===follow)?.agent.name}</Button>}
      <p className="lead">{working > 0 ? `${working} ajan çalışıyor.` : "Şu an çalışan ajan yok."} Ayrıntı ve görev vermek için {show3d ? "bir ajan" : "bir masa"} seç.</p>
      {!supported && <p className="hint">Bu tarayıcı 3D görünümü desteklemiyor. Aynı bilgiler ve işlemler 2D görünümde.</p>}
      {lost && <p className="banner" role="status">{lost} 2D görünüm açıldı.</p>}
      {show3d && deskless > 0 && <p className="hint">Ofiste boş masa kalmadı. {deskless} ajan yalnızca listede ve 2D görünümde bulunuyor.</p>}
      <div className="floor-layout" data-open={open} data-view={show3d ? "3d" : "2d"}>
        {show3d ? (
          <SceneGuard onLost={fail}>
            <Suspense fallback={<div className="scene"><p className="scene-wait" role="status">3D ofis hazırlanıyor…</p></div>}>
              <Scene gather={summon} gathered={assembly} instant={assembly&&skip} onArrivals={count} follow={follow} board={board.join("\n")} world={{weather:world.weather,phase:world.phase,decor:[0,1,2,3].map(i=>layout.decor[layout.level+"-"+i])}} people={people} roomNames={roomNames} selectedId={panel === "closed" ? undefined : selected?.agent.id} onSelect={assembly?()=>{}:select} period={period} quality={quality} reduced={reduced} onEmpty={close} onLost={fail} />
            </Suspense>
          </SceneGuard>
        ) : <FloorPlan groups={assembly?[{id:"gorusme",name:"Görüşme odası",desks:team}]:groups} selectedId={panel === "closed" ? undefined : selected?.agent.id} onSelect={select} />}
        {assembly&&<Assembly skip={()=>skipWalk(true)} arrived={show3d?Math.min(arrived,gathering.length)+Math.max(0,team.length-gathering.length):team.length} members={team.map(d=>d.agent.id)} end={()=>{skipWalk(false);count(0);call(false);}}/>}
        {!assembly&&selected && (
          <aside className="panel" aria-label="Seçilen ajan" inert={!open}>
            <AgentPanel tracking={follow===selected.agent.id} follow={()=>{track(follow?"":selected.agent.id);setPanel("hidden");}} desk={selected} open={open} dismiss={dismiss} />
          </aside>
        )}
        {selected && panel === "hidden" && (
          <Button className="panel-restore" onClick={() => select(selected.agent.id)} aria-label={selected.agent.name + " penceresini göster"}>
            <Avatar id={selected.agent.id} tone={selected.tone} />{selected.agent.name}<Icon name="genislet" />
          </Button>
        )}
      </div>
      <WorldProgress tasks={tasks}/>
    </>
  );
}
