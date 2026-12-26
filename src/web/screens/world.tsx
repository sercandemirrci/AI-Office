import { useEffect, useState } from "react";
import { useOffice } from "../context.ts";
import { assignDesks, rooms, seats } from "../office3d/places.ts";
import { Button, Dialog, Field } from "../ui.tsx";

const climate = { clear: "Güneşli", rain: "Yağmur", snow: "Kar", fog: "Sis", auto: "Değişken" };
const daylight = {
  theme: "Temaya göre",
  clock: "Yerel saat",
  dawn: "Sabah",
  day: "Öğle",
  sunset: "Gün batımı",
  night: "Gece",
};
export interface Layout {
  weather: keyof typeof climate;
  light: keyof typeof daylight;
  floors: string[];
  level: number;
  teams: Record<string, number>;
  seating: Record<string, string>;
  decor: Record<string, string>;
}
const initial: Layout = {
  weather: "clear",
  light: "theme",
  floors: ["Ana kat"],
  level: 0,
  teams: {},
  seating: {},
  decor: {},
};
export function useWorld(dark: boolean) {
  const { session, agents } = useOffice();
  const key = "ai-office-world-" + session.mode;
  const [layout, set] = useState<Layout>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (
        Array.isArray(saved?.floors) &&
        saved.floors.length &&
        saved.floors.every((f: unknown) => typeof f === "string")
      )
        return { ...initial, ...saved };
    } catch {
      /* Kayıt yoksa ilk yerleşimi kullan. */
    }
    return initial;
  });
  const save = (changes: Partial<Layout>) => {
    const next = { ...layout, ...changes };
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Oturum boyunca geçerli. */
    }
  };
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (layout.weather !== "auto" && layout.light !== "clock") return;
    const timer = setInterval(() => tick(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [layout.weather, layout.light]);
  const hour = new Date(now).getHours();
  const phase =
    layout.light === "theme"
      ? dark
        ? "night"
        : "day"
      : layout.light !== "clock"
        ? layout.light
        : hour < 6 || hour >= 20
          ? "night"
          : hour < 10
            ? "dawn"
            : hour < 17
              ? "day"
              : "sunset";
  const weather =
    layout.weather === "auto"
      ? (["clear", "fog", "rain", "clear", "snow"] as const)[Math.floor(now / 600000) % 5]
      : layout.weather;
  const floor = (department: string) => layout.teams[department] ?? 0;
  const staff = agents.filter((a) => floor(a.departmentId) === layout.level && a.status !== "archived");
  const places = assignDesks(staff);
  for (const [agent, seat] of Object.entries(layout.seating)) {
    if (!staff.some((a) => a.id === agent) || !seats.some((s) => s.id === seat && !s.meeting)) continue;
    const occupant = [...places].find(([, value]) => value === seat)?.[0];
    if (occupant) {
      const prior = places.get(agent);
      if (prior) places.set(occupant, prior);
      else places.delete(occupant);
    }
    places.set(agent, seat);
  }
  return { layout, save, phase, weather, places, floor, staff };
}

export function WorldSettings({ world, close }: { world: ReturnType<typeof useWorld>; close(): void }) {
  const { departments } = useOffice();
  const { layout, save, places, staff } = world;
  const [name, setName] = useState("");
  const list = layout.floors.map((v, i) => (
    <option value={i} key={i}>
      {v}
    </option>
  ));
  return (
    <Dialog title="Ofis düzeni" onClose={close}>
      <Field label="Işık">
        {(props) => (
          <select {...props} value={layout.light} onChange={(e) => save({ light: e.target.value as Layout["light"] })}>
            {Object.entries(daylight).map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Hava simülasyonu" hint="Değişken mod on dakikada bir değişir. Konum bilgisi kullanılmaz.">
        {(props) => (
          <select
            {...props}
            value={layout.weather}
            onChange={(e) => save({ weather: e.target.value as Layout["weather"] })}
          >
            {Object.entries(climate).map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
        )}
      </Field>
      <h3>Katlar ve departmanlar</h3>
      <div className="actions">
        <input
          aria-label="Yeni kat adı"
          value={name}
          maxLength={40}
          placeholder="Yeni kat adı"
          onChange={(e) => setName(e.target.value)}
        />
        <Button
          disabled={!name.trim() || layout.floors.includes(name.trim())}
          onClick={() => {
            save({ floors: [...layout.floors, name.trim()], level: layout.floors.length });
            setName("");
          }}
        >
          Kat ekle
        </Button>
      </div>
      {departments
        .filter((d) => d.status === "active")
        .map((d) => (
          <Field key={d.id} label={d.name + " katı"}>
            {(props) => (
              <select
                {...props}
                value={world.floor(d.id)}
                onChange={(e) => save({ teams: { ...layout.teams, [d.id]: Number(e.target.value) } })}
              >
                {list}
              </select>
            )}
          </Field>
        ))}
      <Field label="Düzenlenen kat">
        {(props) => (
          <select {...props} value={layout.level} onChange={(e) => save({ level: Number(e.target.value) })}>
            {list}
          </select>
        )}
      </Field>
      <details>
        <summary>Masa yerleşimi · {staff.length} ajan</summary>
        <p className="hint">Dolu bir masa seçersen iki ajan yer değiştirir. Geçiş yolları korunur.</p>
        {staff.map((a) => (
          <Field key={a.id} label={a.name + " masası"}>
            {(props) => (
              <select
                {...props}
                value={places.get(a.id) ?? ""}
                onChange={(e) => {
                  const seating = { ...layout.seating };
                  for (const member of staff) if (places.has(member.id)) seating[member.id] = places.get(member.id)!;
                  const target = e.target.value;
                  const previous = places.get(a.id);
                  const other = staff.find((person) => places.get(person.id) === target);
                  if (other) {
                    if (previous) seating[other.id] = previous;
                    else delete seating[other.id];
                  }
                  seating[a.id] = target;
                  save({ seating });
                }}
              >
                <option disabled value="">
                  Masa seç
                </option>
                {seats
                  .filter((s) => !s.meeting)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {rooms.find((r) => r.id === s.room)?.name} · {s.id.split("-").at(-1)}
                    </option>
                  ))}
              </select>
            )}
          </Field>
        ))}
      </details>
      <details>
        <summary>Bahçe mobilyaları</summary>
        {["Batı bahçesi", "Doğu bahçesi", "Kuzey terası", "Güney terası"].map((label, i) => {
          const id = layout.level + "-" + i;
          return (
            <Field key={id} label={label}>
              {(props) => (
                <select
                  {...props}
                  value={layout.decor[id] ?? ""}
                  onChange={(e) => save({ decor: { ...layout.decor, [id]: e.target.value } })}
                >
                  <option value="">Boş</option>
                  <option value="bench">Ahşap bank</option>
                  <option value="table">Kafe masası</option>
                  <option value="planter">Çiçeklik</option>
                </select>
              )}
            </Field>
          );
        })}
      </details>
      <p className="hint">Her kat aynı bina planını kullanır. Düzen bu tarayıcıda saklanır.</p>
      <Button tone="primary" onClick={close}>
        Bitti
      </Button>
    </Dialog>
  );
}
