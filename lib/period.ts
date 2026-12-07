/**
 * Date ranges for the finance audit: presets, and the period to compare against.
 * Dates are local `YYYY-MM-DD` strings, the format the finance endpoints take.
 */

export type Range = { from: string; to: string };

const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86_400_000);
const lastDayOfMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

export const PRESETS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "mtd", label: "Month to date" },
  { value: "last_month", label: "Last month" },
  { value: "qtd", label: "Quarter to date" },
  { value: "ytd", label: "Year to date" },
] as const;
export type Preset = (typeof PRESETS)[number]["value"];

export function presetRange(preset: Preset, today = new Date()): Range {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const y = t.getFullYear();
  const m = t.getMonth();
  switch (preset) {
    case "today":
      return { from: ymd(t), to: ymd(t) };
    case "yesterday": {
      const d = addDays(t, -1);
      return { from: ymd(d), to: ymd(d) };
    }
    case "7d":
      return { from: ymd(addDays(t, -6)), to: ymd(t) };
    case "30d":
      return { from: ymd(addDays(t, -29)), to: ymd(t) };
    case "mtd":
      return { from: ymd(new Date(y, m, 1)), to: ymd(t) };
    case "last_month":
      return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) };
    case "qtd":
      return { from: ymd(new Date(y, m - (m % 3), 1)), to: ymd(t) };
    case "ytd":
      return { from: ymd(new Date(y, 0, 1)), to: ymd(t) };
  }
}

/** Which preset a range matches, if any, so the picker can highlight it. */
export function matchPreset(r: Range, today = new Date()): Preset | null {
  return PRESETS.find((p) => {
    const x = presetRange(p.value, today);
    return x.from === r.from && x.to === r.to;
  })?.value ?? null;
}

/**
 * The period to compare a range against.
 * A range that starts on the 1st and stays inside one month (e.g. month to date, or a whole month)
 * compares with the same days of the previous month; any other range with the same number of days just before it.
 */
export function previousRange(r: Range): Range {
  const from = parseYmd(r.from);
  const to = parseYmd(r.to);
  if (from.getDate() === 1 && from.getMonth() === to.getMonth() && from.getFullYear() === to.getFullYear()) {
    const py = from.getMonth() === 0 ? from.getFullYear() - 1 : from.getFullYear();
    const pm = (from.getMonth() + 11) % 12;
    const wholeMonth = to.getDate() === lastDayOfMonth(to.getFullYear(), to.getMonth());
    const endDay = wholeMonth ? lastDayOfMonth(py, pm) : Math.min(to.getDate(), lastDayOfMonth(py, pm));
    return { from: ymd(new Date(py, pm, 1)), to: ymd(new Date(py, pm, endDay)) };
  }
  const len = daysBetween(from, to) + 1;
  return { from: ymd(addDays(from, -len)), to: ymd(addDays(from, -1)) };
}

/** Every day in a range, for filling gaps in a chart. */
export function eachDay(r: Range): string[] {
  const out: string[] = [];
  const end = parseYmd(r.to);
  for (let d = parseYmd(r.from); d <= end && out.length < 400; d = addDays(d, 1)) out.push(ymd(d));
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "1 Dec", or "1–7 Dec", or "28 Nov – 4 Dec 2026" when the years differ from the current one. */
export function rangeLabel(r: Range, today = new Date()): string {
  const a = parseYmd(r.from);
  const b = parseYmd(r.to);
  const year = (d: Date) => (d.getFullYear() !== today.getFullYear() ? ` ${d.getFullYear()}` : "");
  if (r.from === r.to) return `${a.getDate()} ${MONTHS[a.getMonth()]}${year(a)}`;
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    return `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}${year(b)}`;
  }
  return `${a.getDate()} ${MONTHS[a.getMonth()]}${a.getFullYear() !== b.getFullYear() ? ` ${a.getFullYear()}` : ""} – ${b.getDate()} ${MONTHS[b.getMonth()]}${year(b)}`;
}

/** "3 Dec" from "2026-12-03" (also accepts a full timestamp). */
export function shortDay(s: string): string {
  const d = parseYmd(s.slice(0, 10));
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** Percentage change, or null when there is nothing to compare with. */
export function change(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}
