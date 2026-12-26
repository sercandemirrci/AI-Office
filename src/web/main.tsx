import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ApiError, openSession, type Session } from "./api.ts";
import { App } from "./app.tsx";
import { Lights } from "./effects.tsx";
import { LoginNeeded } from "./gate.tsx";
import { LiveProvider } from "./live.tsx";
import { applyDesign, applyTheme, readDesign, readTheme, startEffects } from "./theme.ts";
import { Button } from "./ui.tsx";
import "@fontsource-variable/mona-sans/wdth.css";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/nunito";
import "@fontsource-variable/saira";
import "./style/base.css";
import "./style/shell.css";
import "./style/screens.css";
import "./style/office.css";
import "./style/lab.css";
import "./style/themes.css";

type Start = { session: Session } | { reason: "login" | "offline" } | null;

function Root() {
  const [start, setStart] = useState<Start>(null);
  const load = useCallback(() => {
    openSession().then(
      (session) => setStart({ session }),
      (error: unknown) => setStart({ reason: error instanceof ApiError && error.status === 401 ? "login" : "offline" }),
    );
  }, []);
  useEffect(load, [load]);

  if (!start) return <main className="gate"><p>Panel açılıyor…</p></main>;
  if ("session" in start) return <LiveProvider><App session={start.session} /></LiveProvider>;
  if (start.reason === "login") return <LoginNeeded />;
  return (
    <main className="gate">
      <h1>Yerel servise ulaşılamadı</h1>
      <p>AI Office’i terminalde başlat, sonra yeniden dene.</p>
      <Button tone="primary" onClick={load}>Yeniden dene</Button>
    </main>
  );
}

applyTheme(readTheme());
applyDesign(readDesign());
startEffects();
createRoot(document.getElementById("root")!).render(<><Lights /><Root /></>);
