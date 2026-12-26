import { useState } from "react";
import type { Agent } from "../../server/office/agents.ts";
import type { Playbook } from "../../server/office/playbooks.ts";
import type { PromptPart, PromptUse } from "../../server/office/prompt.ts";
import { api } from "../api.ts";
import { useAction, useData } from "../live.tsx";
import { useOffice } from "../context.ts";
import { linkTo } from "../route.ts";
import { Button, Dialog, Field, Loading, Problem } from "../ui.tsx";

interface PromptView {
  // Kurulumla gelen talimat. Kullanıcının eklediği rolde yoktur.
  standard: Playbook | null;
  uses: { use: PromptUse; title: string; parts: PromptPart[] }[];
}

// Modele giden talimatın tamamı. Yalnızca rol talimatı değiştirilebilir, diğer bölümler güvenlik ve teslim biçimini korur.
export function AgentPrompt({ agent }: { agent: Agent }) {
  const source = useData<PromptView>(`/api/agents/${encodeURIComponent(agent.id)}/prompt`);
  const [chosen, choose] = useState<PromptUse | "">("");
  const [copied, setCopied] = useState(false);
  const action = useAction();
  return (
    <Loading source={source}>
      {({ standard, uses }) => {
        const { parts, use } = uses.find((item) => item.use === chosen) ?? uses[0]!;
        const custom = standard !== null && standard.instruction !== agent.instruction;
        const text = parts.map((part) => part.text).join("\n\n");
        const restore = () => void action.run(() => api("PATCH", `/api/agents/${agent.id}`, {
          expectedVersion: agent.version, changes: { instruction: standard!.instruction, expertise: standard!.expertise },
        }), "Varsayılan talimata dönüldü.");
        return (
          <div className="prompt">
            <p>
              <strong>{standard === null ? "Bu rolü sen ekledin, talimatını sen yazdın." : custom ? "Bu rolün talimatını özelleştirdin." : "Bu rol varsayılan uzmanlık talimatını kullanıyor."}</strong>{" "}
              Her görevde aşağıdaki bölümler sırayla modele gider, ardından görevin kendi metni ve ilgili kayıtlar eklenir.
            </p>
            {uses.length > 1 && (
              <Field label="Kullanım">
                {(props) => <select {...props} value={use} onChange={(event) => { choose(event.target.value as PromptUse); setCopied(false); }}>
                  {uses.map((item) => <option key={item.use} value={item.use}>{item.title}</option>)}
                </select>}
              </Field>
            )}
            {parts.map((part) => (
              <details key={use + part.id} className="prompt-part" open={part.editable}>
                <summary>{part.title} <span className="hint">{part.editable ? "Değiştirebilirsin" : "Sabit"}</span></summary>
                <pre tabIndex={0} aria-label={part.title}>{part.text}</pre>
              </details>
            ))}
            {custom && (
              <details className="prompt-part">
                <summary>Varsayılan talimat <span className="hint">Şu an kullanılmıyor</span></summary>
                <pre tabIndex={0} aria-label="Varsayılan talimat">{standard.instruction}</pre>
              </details>
            )}
            <Problem text={action.error} />
            <div className="actions">
              <Button onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}>Tam metni kopyala</Button>
              {custom && agent.status !== "archived" && <Button disabled={action.busy} onClick={restore}>Varsayılana dön</Button>}
              {copied && <span role="status">Kopyalandı.</span>}
            </div>
          </div>
        );
      }}
    </Loading>
  );
}

export function PromptDialog({ agent, onClose }: { agent: Agent; onClose(): void }) {
  const { project } = useOffice();
  return (
    <Dialog title={`${agent.name} promptu`} onClose={onClose}>
      <AgentPrompt agent={agent} />
      <p><a href={linkTo(project.id, "ajanlar", agent.id)}>Talimatı düzenlemek için ajan sayfasını aç</a></p>
    </Dialog>
  );
}
