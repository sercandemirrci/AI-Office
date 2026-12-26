import type { AgentFields } from "../../server/office/agents.ts";
import type { Specialist } from "../../server/office/playbooks.ts";
import { useOffice } from "../context.ts";
import { useData } from "../live.tsx";
import { Button, Problem } from "../ui.tsx";
import { linkTo } from "../route.ts";
import { providerLabels } from "../labels.ts";

export function Specialists({ start }: { start: (agent: AgentFields) => void }) {
  const { agents, project, departments } = useOffice();
  const source = useData<Omit<Specialist, "summary">[]>("/api/specialists");
  const catalog = source.data ?? [];
  return (
    <details className="lab">
      <summary>Uzman kataloğu · {catalog.length} yeni rol</summary>
      <Problem text={source.error} />
      <p className="hint">
        Uzmanı seçip talimatını ve sağlayıcısını düzenleyebilirsin. Katılan ajanların araç yetkileri başlangıçta
        kapalıdır.
      </p>
      <div className="pinboard">
        {catalog.map((item) => {
          const agent = agents.find((a) => a.name.toLocaleLowerCase("tr") === item.name.toLocaleLowerCase("tr"));
          const dep = departments.find((d) => d.id === item.departmentId);
          return (
            <article className="lab-card" key={item.name}>
              <strong>{item.name}</strong>
              <p>{item.expertise}</p>
              <p className="hint">
                {dep?.name} · {providerLabels[item.provider]}
              </p>
              {agent ? (
                <a href={linkTo(project.id, "ajanlar", agent.id)}>Profile git</a>
              ) : (
                <Button
                  disabled={dep?.status !== "active"}
                  aria-label={item.name + " rolünü ekle"}
                  onClick={() => start(item)}
                >
                  Ekibe kat
                </Button>
              )}
            </article>
          );
        })}
      </div>
    </details>
  );
}
