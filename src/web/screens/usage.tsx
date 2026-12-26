import { useEffect, useRef, useState } from "react";
import type { Connection, Quota } from "../../server/providers/adapter.ts";
import type { Provider } from "../../server/providers/policy.ts";
import { api } from "../api.ts";
import type { QueueState } from "../app.tsx";
import { useOffice } from "../context.ts";
import { formatDuration, formatNumber, formatTime, providerLabels } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { Button, Check, Dialog, Field, Form, Heading, Loading, Problem } from "../ui.tsx";

interface UsageTotals {
  runs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  runsWithoutUsage: number;
  durationMs: number;
}

export interface ProviderSummary {
  provider: Provider;
  quota: { state: Quota["state"]; source?: string; windows?: Quota["windows"]; resetsAt?: number | null; observedAt?: string };
  confirmation: { valid: true; plan: string; validUntil: number; runsLeft: number } | { valid: false; reason: string };
  lastFiveHours: UsageTotals;
  lastSevenDays: UsageTotals;
  events: { type: string; text: string; createdAt: string }[];
}

const quotaLabels = { open: "Açık", exhausted: "Dolu", unknown: "Bilinmiyor" };
const windowName = (minutes: number | null) =>
  minutes === null ? "Süresi bilinmeyen sınır" : minutes === 10_080 ? "Haftalık sınır" : minutes % 1440 === 0 ? `${minutes / 1440} günlük sınır` : `${Math.round(minutes / 60)} saatlik sınır`;
const refreshMs = 5 * 60_000;

// Sayfa açıkken resmî limitler kendiliğinden okunur. Bu okuma model isteği göndermez.
function useFreshLimits(real: boolean, items: ProviderSummary[] | undefined) {
  const latest = useRef(items);
  latest.current = items;
  const loaded = items !== undefined;
  const [reading, setReading] = useState<Provider[]>([]);
  const [failed, setFailed] = useState<Provider[]>([]);
  const [setup, setSetup] = useState<Partial<Record<Provider, Connection["setup"]>>>({});
  const note = (connection: Connection) => {
    setSetup((all) => ({ ...all, [connection.provider]: connection.setup }));
    setFailed((all) => [...all.filter((item) => item !== connection.provider), ...(connection.quota ? [] : [connection.provider])]);
  };
  useEffect(() => {
    if (!real || !loaded) return;
    let stopped = false;
    const read = () => {
      if (document.hidden) return;
      for (const { provider, quota } of latest.current ?? []) {
        if (quota.observedAt && Date.now() - Date.parse(quota.observedAt) < 60_000) continue;
        setReading((all) => [...all.filter((item) => item !== provider), provider]);
        api<Connection>("POST", `/api/providers/${provider}/recheck`).catch(() => null).then((connection) => {
          if (stopped) return;
          setReading((all) => all.filter((item) => item !== provider));
          if (connection) note(connection);
          else setFailed((all) => [...all.filter((item) => item !== provider), provider]);
        });
      }
    };
    read();
    const timer = window.setInterval(read, refreshMs);
    document.addEventListener("visibilitychange", read);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [real, loaded]);
  return { reading, failed, setup, note };
}

const clients = {
  claude: { extension: "Claude Code", publisher: "Anthropic", account: "Claude", url: "https://marketplace.visualstudio.com/items?itemName=anthropic.claude-code" },
  codex: { extension: "ChatGPT (Codex)", publisher: "OpenAI", account: "ChatGPT", url: "https://marketplace.visualstudio.com/items?itemName=openai.chatgpt" },
};

// Kurulum veya giriş eksikse ne yapılacağını söyler. Giriş her zaman resmî istemcide yapılır.
function SetupHelp({ provider, state, other, onSwitch, busy }: { provider: Provider; state: NonNullable<Connection["setup"]>; other: Provider; onSwitch(): void; busy: boolean }) {
  const client = clients[provider];
  return (
    <div className="setup">
      <h3>{state === "missing" ? "Bu bilgisayarda kurulu değil" : "Hesabına giriş yapılmamış"}</h3>
      <ol>
        <li>AI Office klasöründeki <strong>hesap-bagla.cmd</strong> dosyasına çift tıkla. {state === "missing" ? "Resmî uygulamayı kurar ve giriş sayfasını açar." : "Resmî giriş sayfasını açar."}</li>
        <li>Tarayıcıda kendi {client.account} aboneliğinle giriş yap. API anahtarı kullanma.</li>
        <li>Buraya dön ve <strong>Durumu yeniden oku</strong> düğmesine bas.</li>
      </ol>
      <p className="hint">İstersen bunun yerine VS Code’da {client.publisher} yayıncısının <a href={client.url} target="_blank" rel="noreferrer">{client.extension} eklentisini</a> kurup orada giriş yapabilirsin. Parolan AI Office’e girilmez.</p>
      <p className="hint">Bu hizmeti kullanmayacaksan bütün ajanlar {providerLabels[other]} ile çalışabilir. Seçimi sonra Ajanlar ekranından değiştirebilirsin.</p>
      <Button disabled={busy} onClick={onSwitch}>Yalnızca {providerLabels[other]} kullan</Button>
    </div>
  );
}

function Limit({ item }: { item: Quota["windows"][number] }) {
  const used = Math.min(100, Math.max(0, Math.round(item.usedPercent)));
  const name = item.name ? `${item.name} · ${windowName(item.minutes)}` : windowName(item.minutes);
  // Sıfırlanma zamanı geçen yüzde artık geçerli değildir.
  if (item.resetsAt !== null && item.resetsAt <= Date.now()) {
    return <div className="quota"><p>{name}: <span className="hint">{formatTime(item.resetsAt)} saatinde sıfırlandı, yeni değer henüz okunmadı.</span></p></div>;
  }
  return (
    <div className="quota">
      <label>
        <span>{name}: <b>%{used} kullanıldı</b>, %{100 - used} kaldı</span>
        <meter min={0} max={100} high={80} optimum={0} value={used} />
      </label>
      {item.resetsAt && <p className="hint">Sıfırlanma: {formatTime(item.resetsAt)}</p>}
    </div>
  );
}

function Confirm({ provider, onClose }: { provider: Provider; onClose(): void }) {
  const { session } = useOffice();
  const [connection, setConnection] = useState<Connection | null>(null);
  const [checked, setChecked] = useState(false);
  const [runs, setRuns] = useState(10);
  const action = useAction();
  const read = () => void action.run(async () => setConnection(await api<Connection>("POST", `/api/providers/${provider}/recheck`)));
  return (
    <Dialog title={`${providerLabels[provider]} hesabını teyit et`} onClose={onClose}>
      <ol>
        <li>{provider === "claude" ? "claude.ai ayarlarında kullanım kredilerinin kapalı ve bakiyenin 0 olduğunu kontrol et." : "ChatGPT ayarlarında Codex için otomatik kredi yüklemesinin kapalı olduğunu kontrol et."}</li>
        <li>Aşağıdan hesabı oku ve görünen planın senin planın olduğunu doğrula.</li>
      </ol>
      {!connection ? <Button disabled={action.busy} onClick={read}>{action.busy ? "Hesap okunuyor…" : "Hesabı oku"}</Button> : (
        <Form onSubmit={() => void action.run(async () => {
          await api("POST", `/api/providers/${provider}/confirmation`, { plan: connection.plan, paidUsageOff: true, runs });
          onClose();
        }, "Hesap teyit edildi. Bekleyen işler sıraya alındı.")}>
          <p>İstemcinin bildirdiği plan: <strong>{connection.plan ?? "okunamadı"}</strong></p>
          <Field label="En fazla kaç istek gönderilebilir?" hint={`1 ile ${session.limits.maxRuns} arasında. Teyit bir saat sonra kendiliğinden biter.`}>
            {(props) => <input {...props} type="number" required min={1} max={session.limits.maxRuns} value={runs} onChange={(event) => setRuns(Number(event.target.value))} />}
          </Field>
          <Check checked={checked} onChange={setChecked}>Plan doğru. Ek ücretli kullanımın ve otomatik yüklemenin kapalı olduğunu az önce hesabımda gördüm.</Check>
          <Button type="submit" tone="primary" disabled={!checked || !connection.plan || action.busy}>Teyit et ve bekleyen işleri başlat</Button>
        </Form>
      )}
      <Problem text={action.error} />
    </Dialog>
  );
}

function Totals({ title, value }: { title: string; value: UsageTotals }) {
  return (
    <div className="totals">
      <h3>{title}</h3>
      <dl>
        <dt>İstek</dt><dd>{value.runs}</dd>
        <dt>Giriş token</dt><dd>{formatNumber(value.runs === 0 ? 0 : value.inputTokens)}</dd>
        <dt>Çıkış token</dt><dd>{formatNumber(value.runs === 0 ? 0 : value.outputTokens)}</dd>
        <dt>Süre</dt><dd>{formatDuration(value.durationMs)}</dd>
      </dl>
      {value.runsWithoutUsage > 0 && <p className="hint">{value.runsWithoutUsage} istek token bilgisi vermedi.</p>}
    </div>
  );
}

export function Usage() {
  const { session } = useOffice();
  const usage = useData<ProviderSummary[]>("/api/usage");
  const queue = useData<QueueState>("/api/queue");
  const [confirming, setConfirming] = useState<Provider | null>(null);
  const action = useAction();
  const real = session.mode === "gercek";
  const { reading, failed, setup, note } = useFreshLimits(real, usage.data);
  const useOnly = (provider: Provider) => void action.run(() => api("PUT", "/api/agents/provider", { provider }), `Bütün ajanlar ${providerLabels[provider]} kullanıyor.`);
  return (
    <>
      <Heading>Kullanım ve hesap</Heading>
      <p className="lead">{real ? "Gerçek işler, hesabını teyit ettikten sonra bir saat boyunca çalışabilir. Limitler hesabının tamamına aittir. İstek ve token sayıları yalnızca AI Office’in kendi kullanımıdır." : "Demo modu hesaplarına bağlanmaz ve kota harcamaz."}</p>
      <Problem text={action.error} />
      <Loading source={usage}>
        {(items) => (
          <div className="columns">
            {items.map((item) => {
              const other: Provider = item.provider === "claude" ? "codex" : "claude";
              const missing = setup[item.provider];
              const pause = queue.data?.pauses.find((other) => other.provider === item.provider);
              return (
                <section key={item.provider} className="provider" aria-label={providerLabels[item.provider]}>
                  <h2>{providerLabels[item.provider]}</h2>
                  {pause && <p className="problem">Duraklatıldı: {pause.reason}{pause.retryAt && ` Beklenen açılış: ${formatTime(pause.retryAt)}`}</p>}
                  {real && missing && <SetupHelp provider={item.provider} state={missing} other={other} busy={action.busy} onSwitch={() => useOnly(other)} />}
                  {real && !missing && (item.confirmation.valid
                    ? <p>Teyitli: {item.confirmation.plan} planı, {formatTime(item.confirmation.validUntil)} saatine kadar, {item.confirmation.runsLeft} istek hakkı.</p>
                    : <p>{item.confirmation.reason}</p>)}
                  <p>Kota: <strong>{quotaLabels[item.quota.state]}</strong>{item.quota.observedAt && <span className="hint"> {item.quota.source}, {formatTime(item.quota.observedAt)}</span>}{reading.includes(item.provider) && <span className="hint" role="status"> Güncelleniyor…</span>}</p>
                  {item.quota.windows?.map((limit, index) => <Limit key={index} item={limit} />)}
                  {real && !missing && !reading.includes(item.provider) && failed.includes(item.provider) && (
                    <p className="hint">Güncel limit okunamadı{item.quota.windows?.length ? ", son bilinen değer gösteriliyor" : ""}. {item.provider === "claude" ? "claude.ai" : "ChatGPT"} kullanım ekranından bakabilirsin.</p>
                  )}
                  {real && (
                    <div className="actions">
                      {!missing && <Button tone="primary" onClick={() => setConfirming(item.provider)}>Hesabı teyit et</Button>}
                      <Button disabled={action.busy} onClick={() => void action.run(async () => note(await api<Connection>("POST", `/api/providers/${item.provider}/recheck`)), "Hesap durumu okundu.")}>Durumu yeniden oku</Button>
                      {item.confirmation.valid && <Button disabled={action.busy} onClick={() => void action.run(() => api("DELETE", `/api/providers/${item.provider}/confirmation`), "Teyit geri alındı.")}>Teyidi geri al</Button>}
                    </div>
                  )}
                  <div className="split"><Totals title="Son 5 saat" value={item.lastFiveHours} /><Totals title="Son 7 gün" value={item.lastSevenDays} /></div>
                  {item.events.length > 0 && (
                    <details><summary>Hesap olayları</summary><ul className="rows">{item.events.map((event, index) => <li key={index}><span>{event.text}</span><span className="hint">{formatTime(event.createdAt)}</span></li>)}</ul></details>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </Loading>
      {confirming && <Confirm provider={confirming} onClose={() => setConfirming(null)} />}
    </>
  );
}
