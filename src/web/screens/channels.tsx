import { useState } from "react";
import type { Channel, Send } from "../../server/outbound/outbound.ts";
import type { ChannelKind } from "../../server/outbound/targets.ts";
import type { TaskDetail } from "../../server/tasks/report.ts";
import { api, projectPath } from "../api.ts";
import { useOffice } from "../context.ts";
import { channelLabels, firstLine, formatTime, sendLabels } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { linkTo } from "../route.ts";
import { Button, Dialog, Field, Form, Loading, Problem } from "../ui.tsx";

const addressHelp: Record<ChannelKind, { label: string; hint: string }> = {
  ntfy: { label: "Konu adı", hint: "Telefondaki ntfy uygulamasında abone olduğun ad. Adı bilen herkes iletileri okuyabilir, en az 16 karakterlik tahmin edilemeyen bir ad seç." },
  telegram: { label: "Bot anahtarı", hint: "Telegram’da BotFather’ın verdiği anahtar." },
  yerel: { label: "Adres", hint: "Bu bilgisayarda çalışan bir programın adresi. Örnek: http://127.0.0.1:5678/webhook/ofis" },
};

function ChannelForm({ onClose }: { onClose(): void }) {
  const { session } = useOffice();
  const allowed = (session.mode === "demo" ? ["yerel"] : ["ntfy", "telegram", "yerel"]) as ChannelKind[];
  const [kind, setKind] = useState<ChannelKind>(allowed[0]!);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [recipient, setRecipient] = useState("");
  const action = useAction();
  const save = () => void action.run(async () => {
    await api("POST", "/api/channels", { kind, name, address, ...(kind === "telegram" && { recipient }) });
    onClose();
  }, "Bağlantı eklendi.");
  return (
    <Dialog title="Yeni dış bağlantı" onClose={onClose}>
      <Form onSubmit={save}>
        <Field label="Tür" hint={session.mode === "demo" ? "Demo dışarı bağlanmaz, yalnızca bu bilgisayardaki bir adres eklenebilir." : "Yalnızca ücretsiz hedefler listelenir."}>
          {(props) => (
            <select {...props} value={kind} onChange={(event) => { setKind(event.target.value as ChannelKind); setAddress(""); }}>
              {allowed.map((value) => <option key={value} value={value}>{channelLabels[value]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Bağlantı adı">{(props) => <input {...props} required maxLength={60} value={name} onChange={(event) => setName(event.target.value)} />}</Field>
        <Field label={addressHelp[kind].label} hint={addressHelp[kind].hint}>
          {(props) => <input {...props} type={kind === "telegram" ? "password" : "text"} autoComplete="off" spellCheck={false} required maxLength={500} value={address} onChange={(event) => setAddress(event.target.value)} />}
        </Field>
        {kind === "telegram" && (
          <Field label="Sohbet numarası" hint="Botla konuştuğun sohbetin veya grubun numarası.">
            {(props) => <input {...props} required maxLength={40} autoComplete="off" value={recipient} onChange={(event) => setRecipient(event.target.value)} />}
          </Field>
        )}
        <Problem text={action.error} />
        <Button type="submit" tone="primary" disabled={action.busy}>Kaydet</Button>
      </Form>
    </Dialog>
  );
}

export function ChannelSettings() {
  const channels = useData<Channel[]>("/api/channels");
  const [adding, setAdding] = useState(false);
  const action = useAction();
  return (
    <section>
      <h2>Dış bağlantılar</h2>
      <p>Tamamlanan bir görevin sonucunu buradaki hedeflere gönderebilirsin. Hiçbir şey kendiliğinden gönderilmez, her gönderim metni gösterilerek ayrıca onaylanır. Adresler Windows hesabına bağlı olarak şifrelenir.</p>
      <Button onClick={() => setAdding(true)}>Bağlantı ekle</Button>
      <Problem text={action.error} />
      <Loading source={channels}>
        {(items) => items.length === 0 ? <p className="hint">Dış bağlantı yok.</p> : (
          <ul className="rows">
            {items.map((item) => (
              <li key={item.id}>
                <div><p><strong>{item.name}</strong></p><p className="hint">{channelLabels[item.kind]} · {item.host}</p></div>
                <Button aria-label={`Kaldır: ${item.name}`} disabled={action.busy} onClick={() => void action.run(() => api("DELETE", `/api/channels/${item.id}`), "Bağlantı kaldırıldı ve adresi silindi.")}>Kaldır</Button>
              </li>
            ))}
          </ul>
        )}
      </Loading>
      {adding && <ChannelForm onClose={() => setAdding(false)} />}
    </section>
  );
}

const bytes = (text: string) => new TextEncoder().encode(text).length;

function SendForm({ task, channels, onClose }: { task: TaskDetail; channels: Channel[]; onClose(): void }) {
  const { session } = useOffice();
  const limit = session.limits.maxTextBytes;
  const [channelId, setChannelId] = useState(channels[0]!.id);
  const [text, setText] = useState(() => {
    const full = [firstLine(task.request), ...task.report.results.flatMap((item) => item.output ?? [])].join("\n\n");
    let end = full.length;
    while (bytes(full.slice(0, end)) > limit) end -= 50;
    return full.slice(0, end);
  });
  const size = bytes(text);
  const action = useAction();
  const send = () => void action.run(async () => {
    await api("POST", projectPath(task.projectId, `/tasks/${task.id}/send-request`), { channelId, text });
    onClose();
    location.hash = linkTo(task.projectId, "onaylar");
  }, "Onay isteği açıldı.");
  return (
    <Dialog title="Sonucu dışarı gönder" onClose={onClose}>
      <Form onSubmit={send}>
        <Field label="Hedef">
          {(props) => <select {...props} value={channelId} onChange={(event) => setChannelId(event.target.value)}>{channels.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.host})</option>)}</select>}
        </Field>
        <Field label="Gönderilecek metin" hint={size > limit ? `Metin ${size - limit} bayt fazla. Kısalt.` : "Yalnızca burada yazan metin gider. Kişisel veya gizli bilgi varsa çıkar."}>
          {(props) => <textarea {...props} required rows={10} value={text} onChange={(event) => setText(event.target.value)} />}
        </Field>
        <Problem text={action.error} />
        <Button type="submit" tone="primary" disabled={action.busy || size > limit}>Onay isteği aç</Button>
      </Form>
    </Dialog>
  );
}

// Tamamlanan görevin sayfasındaki gönderim bölümü.
export function TaskSends({ task }: { task: TaskDetail }) {
  const channels = useData<Channel[]>("/api/channels");
  const sends = useData<Send[]>(projectPath(task.projectId, "/sends"));
  const [sending, setSending] = useState(false);
  const action = useAction();
  const mine = sends.data?.filter((item) => item.taskId === task.id) ?? [];
  const settle = (item: Send, arrived: boolean) =>
    void action.run(() => api("PUT", projectPath(task.projectId, `/sends/${item.id}/result`), { arrived }), "Gönderim sonucu kaydedildi.");
  if (!channels.data) return <Problem text={channels.error} />;
  return (
    <section>
      <h2>Dışarı gönder</h2>
      {channels.data.length === 0
        ? <p className="hint">Dış bağlantı yok. <a href={linkTo(task.projectId, "ayarlar")}>Ayarlardan ekle</a></p>
        : <Button onClick={() => setSending(true)}>Sonucu gönder…</Button>}
      <Problem text={action.error ?? sends.error} />
      {mine.length > 0 && (
        <ul className="rows">
          {mine.map((item) => (
            <li key={item.id}>
              <div><p><strong>{item.channelName}:</strong> {sendLabels[item.status]}</p><p className="hint">{item.detail} {formatTime(item.createdAt)}</p></div>
              {item.status === "unknown" && (
                <span className="actions">
                  <Button disabled={action.busy} onClick={() => settle(item, true)}>Ulaştı</Button>
                  <Button disabled={action.busy} onClick={() => settle(item, false)}>Ulaşmadı</Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {sending && <SendForm task={task} channels={channels.data} onClose={() => setSending(false)} />}
    </section>
  );
}
