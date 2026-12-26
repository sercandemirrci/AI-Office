import { useState } from "react";
import { api } from "../api.ts";
import { Capabilities } from "../capabilities.tsx";
import { useOffice } from "../context.ts";
import { formatTime } from "../labels.ts";
import { useAction, useData } from "../live.tsx";
import { linkTo } from "../route.ts";
import { applyDesign, applyEffects, applyTheme, designs, readDesign, readEffects, readTheme, type Effects, type Theme } from "../theme.ts";
import { Button, Heading, Loading, Problem } from "../ui.tsx";
import { ChannelSettings } from "./channels.tsx";

type Counts = Record<"projects" | "tasks" | "memory" | "files", number>;
interface Backup { id: string; kind: "elle" | "otomatik"; createdAt: string; counts: Counts; damaged: string[]; expired: boolean }
interface Storage { current: string; next: string; restartRequired: boolean; restores: { id: string; backupCreatedAt: string; verifiedAt: string; counts: Counts }[] }

const themes: [Theme, string][] = [["sistem", "Windows ayarı"], ["acik", "Açık"], ["koyu", "Koyu"]];
const effectChoices: [Effects, string][] = [["acik", "Açık"], ["sistem", "Windows ayarı"], ["kapali", "Kapalı"]];
const describe = (counts: Counts) => `${counts.projects} proje, ${counts.tasks} görev, ${counts.memory} hafıza kaydı, ${counts.files} dosya`;

export function Settings() {
  const { session, project } = useOffice();
  const [design, setDesign] = useState(readDesign);
  const [theme, setTheme] = useState(readTheme);
  const [effects, setEffects] = useState(readEffects);
  const [requested, setRequested] = useState(false);
  const backups = useData<Backup[]>("/api/backups");
  const storage = useData<Storage>("/api/storage");
  const action = useAction();
  const minutes = (ms: number) => `${ms / 60_000} dakika`;
  const locations = storage.data ? [{ id: "ana", title: "Ana veri" }, ...storage.data.restores.map((item) => ({ id: item.id, title: `${formatTime(item.backupCreatedAt)} yedeğinin kopyası` }))] : [];

  return (
    <>
      <Heading>Ayarlar</Heading>
      <section>
        <h2>Görünüm</h2>
        <h3 id="tema">Tema</h3>
        <ul className="theme-list" aria-labelledby="tema">
          {designs.map((item) => (
            <li key={item.id}>
              <Button className="theme-card" aria-pressed={design === item.id} onClick={() => { setDesign(item.id); applyDesign(item.id); }}>
                <span className="theme-preview" data-tema={item.id} aria-hidden="true">
                  <span className="theme-preview-menu"><i /><i /><i /><i /></span>
                  <span className="theme-preview-page"><b>Ofis</b><i><i /><i /><i /></i></span>
                </span>
                <strong>{item.name}</strong>
                <small>{item.text}</small>
              </Button>
            </li>
          ))}
        </ul>
        <div className="switch" role="group" aria-label="Renk modu">
          <span className="switch-name" aria-hidden="true">Renk modu</span>
          {themes.map(([value, text]) => <Button key={value} aria-pressed={theme === value} onClick={() => { setTheme(value); applyTheme(value); }}>{text}</Button>)}
        </div>
        <div className="switch" role="group" aria-label="Hareket ve saydamlık">
          <span className="switch-name" aria-hidden="true">Hareket ve saydamlık</span>
          {effectChoices.map(([value, text]) => <Button key={value} aria-pressed={effects === value} onClick={() => { setEffects(value); applyEffects(value); }}>{text}</Button>)}
        </div>
        <p className="hint">Kapatırsan animasyonlar durur, 3D ofisteki karakterler yürümeden yer değiştirir ve Cam ofis temasının panelleri düz renk olur.</p>
      </section>
      <Capabilities />
      <section>
        <h2>Bağlantı ve veri izni</h2>
        <p>Sağlayıcı hesapları <a href={linkTo(project.id, "kullanim")}>Kullanım ve hesap</a> ekranında, projelerin veri paylaşım izni <a href={linkTo(project.id, "projeler")}>Projeler</a> ekranında yönetilir.</p>
      </section>
      <ChannelSettings />
      <section>
        <h2>Çalışma sınırları</h2>
        <dl>
          <dt>Bir adım için deneme</dt><dd>{session.limits.maxAttempts}</dd>
          <dt>Bir deneme en fazla</dt><dd>{minutes(session.limits.attemptMs)}</dd>
          <dt>Bir görev en fazla</dt><dd>{minutes(session.limits.taskMs)}</dd>
          <dt>Aynı anda</dt><dd>Sağlayıcı başına 1 iş</dd>
        </dl>
        <p className="hint">Bu sınırlar kotanı korur ve panelden değiştirilemez.</p>
      </section>
      <section>
        <h2>Yedekler</h2>
        <p>Her gün otomatik yedek alınır. Yedekler bu bilgisayarda durur, disk arızasına karşı <code>.ai-office</code> klasörünü başka bir yere de kopyala.</p>
        <Button disabled={action.busy} onClick={() => void action.run(() => api("POST", "/api/backups"), "Yedek alındı.")}>Şimdi yedekle</Button>
        <Problem text={action.error} />
        {requested && <p role="status">Silme isteği açıldı. <a href={linkTo(project.id, "onaylar")}>Onaylar ekranında karar ver</a></p>}
        <Loading source={backups}>
          {(items) => items.length === 0 ? <p className="hint">Henüz yedek yok.</p> : (
            <ul className="rows">
              {items.map((item, index) => {
                const name = formatTime(item.createdAt);
                return (
                  <li key={item.id}>
                    <div>
                      <p><strong>{name}</strong> {item.kind === "otomatik" ? "otomatik" : "elle alındı"}</p>
                      <p className="hint">{describe(item.counts)}{item.damaged.length > 0 && ` · ${item.damaged.length} dosya eksik`}{item.expired && " · 7 günden eski"}</p>
                    </div>
                    <span className="actions">
                      <Button aria-label={`Geri yüklemeye hazırla: ${name}`} disabled={action.busy}
                        onClick={() => void action.run(() => api("POST", `/api/backups/${item.id}/restore`), "Yedek doğrulandı ve ayrı bir kopya hazırlandı.")}>Geri yüklemeye hazırla</Button>
                      {index > 0 && <Button tone="danger" aria-label={`Kalıcı sil…: ${name}`} disabled={action.busy}
                        onClick={() => void action.run(async () => { await api("POST", `/api/backups/${item.id}/delete-request`); setRequested(true); }, "Silme isteği açıldı.")}>Kalıcı sil…</Button>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Loading>
      </section>
      {storage.data && locations.length > 1 && (
        <section>
          <h2>Kullanılan veri</h2>
          <p>Hazırlanan kopyayı seçersen bir sonraki açılışta kullanılır. Şimdiki verin silinmez, geri dönebilirsin.</p>
          {storage.data.restartRequired && <p className="problem">Seçimin AI Office yeniden başlatılınca uygulanacak.</p>}
          <ul className="rows">
            {locations.map((item) => (
              <li key={item.id}>
                <div><p><strong>{item.title}</strong></p><p className="hint">{item.id === storage.data!.current && "Şu an kullanılıyor. "}{item.id === storage.data!.next && "Sonraki açılışta kullanılacak."}</p></div>
                {item.id !== storage.data!.next && <Button aria-label={`Sonraki açılışta kullan: ${item.title}`} disabled={action.busy} onClick={() => void action.run(() => api("PUT", "/api/storage", { id: item.id }), "Seçim kaydedildi. Yeniden başlatınca uygulanacak.")}>Sonraki açılışta kullan</Button>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
