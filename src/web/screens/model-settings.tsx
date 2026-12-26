import { useState } from "react";
import type { AgentFields } from "../../server/office/agents.ts";
import { defaults, models, levels, efforts } from "../../server/providers/models.ts";
import { api } from "../api.ts";
import { useOffice } from "../context.ts";
import { providerLabels } from "../labels.ts";
import { useAction } from "../live.tsx";
import { Button, Field, Dialog, Form, Problem } from "../ui.tsx";

type Choice = Pick<AgentFields, "provider" | "inference">;

export function ModelFields({ value, change }: { value: Choice; change: (selection: Choice) => void }) {
  const { provider, inference = defaults(provider) } = value;
  const available = efforts(provider);
  return (
    <>
      <Field label="Sağlayıcı">
        {(p) => (
          <select
            {...p}
            value={provider}
            onChange={(e) => {
              const next = e.target.value as Choice["provider"];
              change({ provider: next, inference: defaults(next) });
            }}
          >
            {Object.entries(providerLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="model-fields">
        <Field label="Model">
          {(p) => (
            <select
              {...p}
              value={inference.model}
              onChange={(e) => {
                const model = e.target.value;
                const effort = inference.effort;
                change({ provider, inference: { model, effort } });
              }}
            >
              {Object.entries(models[provider]).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Efor">
          {(p) => (
            <select
              {...p}
              value={inference.effort}
              onChange={(e) => change({ provider, inference: { ...inference, effort: e.target.value } })}
            >
              {available.map((key) => (
                <option key={key} value={key}>
                  {levels[key as keyof typeof levels]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <p className="hint">
        Erişim aboneliğe bağlıdır. Yüksek efor daha uzun sürebilir ve daha fazla kota kullanabilir. Otomatik eforu
        istemci belirler.
      </p>
    </>
  );
}

export function TeamModels({ close, done }: { close(): void; done(text: string): void }) {
  const { agents } = useOffice();
  const action = useAction();
  const [value, change] = useState<Choice>({ provider: "codex", inference: defaults("codex") });
  const [onlyCurrent, scope] = useState(true);
  const eligible = agents.filter((a) => a.status !== "archived" && (!onlyCurrent || a.provider === value.provider));
  const count = eligible.filter(
    (a) =>
      a.provider !== value.provider ||
      a.inference.model !== value.inference?.model ||
      a.inference.effort !== value.inference?.effort,
  ).length;
  return (
    <Dialog title="Model ve efor" onClose={close}>
      <Form
        onSubmit={() =>
          void action.run(async () => {
            const { changed } = await api<{ changed: number }>("PUT", "/api/agents/provider", {
              ...value,
              onlyCurrent,
            });
            done(changed + " ajanın model ve efor ayarları güncellendi.");
          })
        }
      >
        <ModelFields value={value} change={change} />
        <Field label="Uygulanacak ajanlar">
          {(p) => (
            <select
              {...p}
              value={onlyCurrent ? "current" : "all"}
              onChange={(e) => scope(e.target.value === "current")}
            >
              <option value="current">Yalnız {providerLabels[value.provider]} kullananlar</option>
              <option value="all">Tüm ekip · Sağlayıcıyı da değiştir</option>
            </select>
          )}
        </Field>
        <p className="hint" role="status">
          {eligible.length} ajandan {count} tanesinin kişisel ayarı değişecek. Arşivdeki ajanlar ve başlamış denemeler
          korunur.
        </p>
        <Problem text={action.error} />
        <div className="actions">
          <Button type="submit" tone="primary" disabled={action.busy || !count}>
            Ayarları uygula
          </Button>
          <Button onClick={close}>Vazgeç</Button>
        </div>
      </Form>
    </Dialog>
  );
}
