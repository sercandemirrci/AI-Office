import { OfficeError } from "../office/agents.ts";

export type Rule =
  | { type: "once"; date: string; time: string }
  // 1 Pazartesi, 7 Pazar.
  | { type: "weekly"; days: number[]; time: string }
  // Ayın bu günü yoksa o ayın son günü kullanılır.
  | { type: "monthly"; day: number; time: string };

// Aylık kuralda iki çalışma arasında en çok 31 gün vardır.
const searchDays = 40;

const matches = (rule: Rule, date: Temporal.PlainDate) => {
  if (rule.type === "once") return date.toString() === rule.date;
  if (rule.type === "weekly") return rule.days.includes(date.dayOfWeek);
  return date.day === Math.min(rule.day, date.daysInMonth);
};

// Yaz saatine geçerken atlanan saat ileri kayar, geri alınırken yinelenen saatin yalnızca ilki kullanılır.
const instant = (date: Temporal.PlainDate, time: string, zone: string) =>
  date.toPlainDateTime(Temporal.PlainTime.from(time)).toZonedDateTime(zone, { disambiguation: "compatible" }).epochMilliseconds;

// Verilen andan sonraki ilk çalışma zamanı. Başka çalışma yoksa null döner.
export function nextAfter(rule: Rule, zone: string, after: number): number | null {
  if (rule.type === "once") {
    const at = instant(Temporal.PlainDate.from(rule.date), rule.time, zone);
    return at > after ? at : null;
  }
  // Atlanan saat gece yarısını aşabildiği için bir önceki günden başlanır.
  const start = Temporal.Instant.fromEpochMilliseconds(after).toZonedDateTimeISO(zone).toPlainDate().subtract({ days: 1 });
  for (let offset = 0; offset <= searchDays; offset += 1) {
    const date = start.add({ days: offset });
    if (!matches(rule, date)) continue;
    const at = instant(date, rule.time, zone);
    if (at > after) return at;
  }
  return null;
}

export function checkRule(rule: Rule, zone: string): Rule {
  try {
    Temporal.Now.zonedDateTimeISO(zone);
  } catch {
    throw new OfficeError(400, "Saat dilimi tanınmadı.");
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(rule.time)) throw new OfficeError(400, "Saat 09:00 biçiminde olmalı.");
  if (rule.type === "weekly") {
    const days = [...new Set(rule.days)].sort((a, b) => a - b);
    if (days.length === 0 || days.some((day) => !Number.isInteger(day) || day < 1 || day > 7)) throw new OfficeError(400, "En az bir gün seçin.");
    return { type: "weekly", days, time: rule.time };
  }
  if (rule.type === "monthly") {
    if (!Number.isInteger(rule.day) || rule.day < 1 || rule.day > 31) throw new OfficeError(400, "Ayın günü 1 ile 31 arasında olmalı.");
    return { type: "monthly", day: rule.day, time: rule.time };
  }
  try {
    return { type: "once", date: Temporal.PlainDate.from(rule.date).toString(), time: rule.time };
  } catch {
    throw new OfficeError(400, "Tarih geçerli değil.");
  }
}
