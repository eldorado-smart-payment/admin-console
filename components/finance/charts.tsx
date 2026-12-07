"use client";

/**
 * Small, dependency-free charts for the finance audit: a multi-series trend chart with a
 * hover read-out, a profit bridge, sparklines, share bars and change chips.
 * Every figure stays readable as text (tooltips, labels), so the charts help auditing
 * rather than replace the numbers.
 */
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { formatCount, formatMoney } from "@/lib/format";
import { shortDay } from "@/lib/period";

export const SERIES_COLORS = {
  navy: "#1e3a8a",
  gold: "#c08a00",
  green: "#2e7d32",
  red: "#c62828",
  blue: "#0284c7",
  purple: "#7c3aed",
} as const;

/** ₦1.2M, ₦850K, ₦420: for axes and tight spaces. Full figures stay in tooltips and tables. */
export function compactMoney(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (a >= 1e9) return `${sign}₦${(a / 1e9).toFixed(a >= 1e10 ? 0 : 1)}B`;
  if (a >= 1e6) return `${sign}₦${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e3) return `${sign}₦${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}K`;
  return `${sign}₦${Math.round(a)}`;
}

/** A round step (1, 2 or 5 times a power of ten) so `parts` steps cover `v`: axis labels like 0, 5K, 10K. */
function niceStep(v: number, parts = 4): number {
  if (v <= 0) return 1;
  const raw = v / parts;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * p) return m * p;
  return 10 * p;
}

export type Series = { key: string; label: string; color: string; values: number[] };

/**
 * Lines over days, with a shared hover read-out of every series for that day.
 * `days` are YYYY-MM-DD; each series has one value per day.
 */
export function TrendChart({ days, series, format = formatMoney, height = 220, empty = "No activity in this period." }: {
  days: string[];
  series: Series[];
  format?: (n: number) => string;
  height?: number;
  empty?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((s) => s.values);
  if (days.length === 0 || series.length === 0 || all.every((v) => v === 0)) {
    return <p className="p-8 text-center text-body-sm text-on-surface-variant">{empty}</p>;
  }
  const lo = Math.min(0, ...all);
  const top = Math.max(0, ...all);
  const step = niceStep(top - lo);
  const hi = Math.max(step, Math.ceil(top / step) * step);
  const min = lo < 0 ? Math.floor(lo / step) * step : 0;
  const span = hi - min || 1;
  const W = 1000;
  const H = 100;
  const x = (i: number) => (days.length === 1 ? W / 2 : (i / (days.length - 1)) * W);
  const y = (v: number) => H - ((v - min) / span) * H;
  const ticks = Array.from({ length: Math.round(span / step) + 1 }, (_, i) => min + i * step);
  const axisFormat = format === formatMoney ? compactMoney : format;
  // About five labels fit on a phone; the last day is always labelled.
  const labelEvery = Math.max(1, Math.ceil(days.length / 5));

  return (
    <div className="p-4">
      <div className="flex flex-wrap gap-x-4 gap-y-1 mb-3 text-[12px]">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 text-on-surface-variant">
            <span className="w-3 h-[3px] rounded-full" style={{ background: s.color }} /> {s.label}
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        {/* Y axis */}
        <div className="relative w-12 shrink-0 text-[10px] text-outline tabular-nums" style={{ height }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${((hi - t) / span) * 100}%` }}>
              {axisFormat(t)}
            </span>
          ))}
        </div>
        <div className="relative flex-1 min-w-0" style={{ height }} onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible" aria-hidden>
            {ticks.map((t) => (
              <line key={t} x1={0} x2={W} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#94a3b8" : "#e2e8f0"} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {series.map((s, si) => {
              const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
              return (
                <g key={s.key}>
                  {si === 0 && (
                    <polygon points={`${x(0)},${y(Math.max(min, 0))} ${pts} ${x(s.values.length - 1)},${y(Math.max(min, 0))}`} fill={s.color} opacity={0.08} />
                  )}
                  <polyline points={pts} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                </g>
              );
            })}
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke="#64748b" strokeDasharray="3 3" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
          </svg>
          {/* Points on hover */}
          {hover !== null &&
            series.map((s) => (
              <span
                key={s.key}
                className="absolute w-2.5 h-2.5 rounded-full border-2 border-white -translate-x-1/2 -translate-y-1/2 shadow pointer-events-none"
                style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(s.values[hover]) / H) * 100}%`, background: s.color }}
              />
            ))}
          {/* Hover targets, one per day */}
          <div className="absolute inset-0 flex">
            {days.map((d, i) => (
              <div key={d} className="flex-1 h-full" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
            ))}
          </div>
          {hover !== null && (
            <div
              className="absolute top-0 z-10 pointer-events-none bg-white/95 backdrop-blur border border-outline-variant rounded-lg shadow-lg px-3 py-2 text-[12px] min-w-40"
              style={hover > days.length / 2 ? { right: `${100 - (x(hover) / W) * 100 + 2}%` } : { left: `${(x(hover) / W) * 100 + 2}%` }}
            >
              <p className="font-bold text-primary mb-1">{shortDay(days[hover])}</p>
              {series.map((s) => (
                <p key={s.key} className="flex justify-between gap-4 tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
                    <span className="w-2 h-2 rounded-full" style={{ background: s.color }} /> {s.label}
                  </span>
                  <b>{format(s.values[hover])}</b>
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
      {/* X axis */}
      <div className="relative ml-14 mt-1 h-4 text-[10px] text-outline">
        {days.map((d, i) =>
          (i % labelEvery === 0 && days.length - 1 - i >= labelEvery / 2) || i === days.length - 1 ? (
            <span
              key={d}
              className={`absolute whitespace-nowrap ${i === 0 && days.length > 1 ? "" : i === days.length - 1 && days.length > 1 ? "-translate-x-full" : "-translate-x-1/2"}`}
              style={{ left: `${(x(i) / W) * 100}%` }}
            >
              {shortDay(d)}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}

/** A tiny line, for a stat card. */
export function Sparkline({ values, color = SERIES_COLORS.navy }: { values: number[]; color?: string }) {
  if (values.length < 2 || values.every((v) => v === 0)) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - ((v - lo) / span) * 26}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="w-full h-7" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/** "▲ 12.4%" against the previous period. `upIsGood` false for costs. */
export function Delta({ pct, upIsGood = true, label }: { pct: number | null; upIsGood?: boolean; label?: string }) {
  if (pct === null) return <span className="text-[11px] text-outline">No comparison{label ? ` ${label}` : ""}</span>;
  const flat = Math.abs(pct) < 0.05;
  const good = flat ? null : (pct > 0) === upIsGood;
  const cls = flat ? "bg-surface-container text-on-surface-variant" : good ? "bg-[#E8F5E9] text-[#2E7D32]" : "bg-[#FFEBEE] text-[#C62828]";
  return (
    <span className="inline-flex items-center gap-1 text-[11px]">
      <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-bold tabular-nums ${cls}`}>
        <Icon name={flat ? "trending_flat" : pct > 0 ? "trending_up" : "trending_down"} className="text-[14px]" />
        {Math.abs(pct) >= 1000 ? ">999" : Math.abs(pct).toFixed(1)}%
      </span>
      {label && <span className="text-outline">{label}</span>}
    </span>
  );
}

/** A KPI card: value, change against the previous period, previous value, and a sparkline. */
export function KpiCard({ label, value, previous, pct, upIsGood = true, spark, tone, hint, format = formatMoney }: {
  label: string;
  value: number;
  previous?: number | null;
  pct: number | null;
  upIsGood?: boolean;
  spark?: number[];
  tone?: "bad" | "warn";
  hint?: string;
  format?: (n: number) => string;
}) {
  const border = tone === "bad" ? "border-l-4 border-l-error" : tone === "warn" ? "border-l-4 border-l-[#f0bf56]" : "";
  return (
    <div className={`bg-white rounded-xl border border-outline-variant p-4 flex flex-col gap-1.5 ${border}`} title={hint}>
      <p className="text-[10px] text-outline uppercase tracking-wider font-bold flex items-center gap-1">
        {label}
        {hint && <Icon name="info" className="text-[13px] text-outline/70" />}
      </p>
      <p className={`text-body-lg sm:text-headline-md font-bold tabular-nums break-words ${value < 0 ? "text-error" : "text-primary"}`}>{format(value)}</p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Delta pct={pct} upIsGood={upIsGood} />
        {previous !== undefined && previous !== null && <span className="text-[11px] text-outline tabular-nums">was {format(previous)}</span>}
      </div>
      {spark && <Sparkline values={spark} color={upIsGood ? SERIES_COLORS.navy : SERIES_COLORS.gold} />}
    </div>
  );
}

/** A bar showing a row's share of the column total, with the figure beside it. */
export function ShareBar({ value, total, children, color = SERIES_COLORS.navy }: { value: number; total: number; children?: ReactNode; color?: string }) {
  const pct = total > 0 ? Math.max(0, Math.min(100, (value / total) * 100)) : 0;
  return (
    <div className="flex items-center justify-end gap-2 min-w-36">
      <span className="tabular-nums whitespace-nowrap">{children}</span>
      <span className="w-16 h-1.5 bg-surface-container rounded-full overflow-hidden shrink-0" title={`${pct.toFixed(1)}% of total`}>
        <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
      </span>
    </div>
  );
}

export type BridgeStep = { label: string; value: number; kind: "start" | "add" | "less" | "total"; hint?: string };

/**
 * A profit bridge (waterfall): from what we charged to what we kept.
 * Each step is a bar offset from where the previous one ended, so every cost is visible as a bite.
 */
export function ProfitBridge({ steps }: { steps: BridgeStep[] }) {
  const bars: (BridgeStep & { start: number; end: number })[] = [];
  let running = 0;
  for (const s of steps) {
    if (s.kind === "start" || s.kind === "total") {
      bars.push({ ...s, start: 0, end: s.value });
      running = s.value;
    } else {
      const end = running + (s.kind === "add" ? s.value : -s.value);
      bars.push({ ...s, start: running, end });
      running = end;
    }
  }
  const hi = Math.max(1, ...bars.map((b) => Math.max(b.start, b.end)));
  const lo = Math.min(0, ...bars.map((b) => Math.min(b.start, b.end)));
  const span = hi - lo || 1;
  const pos = (v: number) => ((v - lo) / span) * 100;
  const colour = (k: BridgeStep["kind"]) =>
    k === "start" ? SERIES_COLORS.navy : k === "add" ? SERIES_COLORS.green : k === "less" ? SERIES_COLORS.red : SERIES_COLORS.gold;

  return (
    <div className="p-4 space-y-2.5">
      {bars.map((b) => {
        const left = pos(Math.min(b.start, b.end));
        const width = Math.max(0.6, Math.abs(pos(b.end) - pos(b.start)));
        const bold = b.kind === "start" || b.kind === "total";
        return (
          <div key={b.label} className="grid grid-cols-[1fr_auto] sm:grid-cols-[minmax(7rem,10rem)_1fr_auto] items-center gap-x-3 gap-y-1" title={b.hint}>
            <span className={`text-[12px] ${bold ? "font-bold text-primary" : "text-on-surface-variant"}`}>
              {b.kind === "less" ? "− " : b.kind === "add" ? "+ " : b.kind === "total" ? "= " : ""}
              {b.label}
            </span>
            <span className="relative h-4 sm:h-5 bg-surface-container-low rounded col-span-2 order-last sm:col-span-1 sm:order-none">
              <span className="absolute top-0 bottom-0 rounded" style={{ left: `${left}%`, width: `${width}%`, background: colour(b.kind) }} />
            </span>
            <span className={`text-[12px] tabular-nums text-right min-w-24 ${bold ? "font-bold" : ""} ${b.kind === "total" && b.value < 0 ? "text-error" : ""}`}>
              {b.kind === "less" ? `−${formatMoney(b.value)}` : formatMoney(b.value)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Horizontal bars ranking a few items, e.g. net profit by provider. */
export function RankBars({ items, format = formatMoney }: { items: { label: string; value: number; sub?: string }[]; format?: (n: number) => string }) {
  if (items.length === 0) return <p className="p-6 text-center text-body-sm text-on-surface-variant">Nothing to show.</p>;
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  return (
    <div className="p-4 space-y-3">
      {items.map((i) => (
        <div key={i.label}>
          <div className="flex justify-between gap-2 text-[12px] mb-1">
            <span className="font-bold text-primary truncate">{i.label}</span>
            <span className={`tabular-nums ${i.value < 0 ? "text-error font-bold" : ""}`}>{format(i.value)}</span>
          </div>
          <div className="h-2 bg-surface-container rounded-full overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${(Math.abs(i.value) / max) * 100}%`, background: i.value < 0 ? SERIES_COLORS.red : SERIES_COLORS.navy }} />
          </div>
          {i.sub && <p className="text-[11px] text-outline mt-0.5">{i.sub}</p>}
        </div>
      ))}
    </div>
  );
}

export const countFormat = (n: number) => formatCount(n);

/** Distinct colours for categories (biller types etc.), stable by position. */
export const CATEGORY_COLORS = ["#1e3a8a", "#c08a00", "#2e7d32", "#0284c7", "#c62828", "#7c3aed", "#db2777", "#0f766e", "#64748b"];

export type Slice = { key: string; label: string; value: number; color?: string };

/**
 * A donut with a legend. Hover a slice or legend row to highlight it; click to pick it
 * (e.g. focus the dashboard on that biller type). Small slices beyond `max` are grouped as "Other".
 */
export function Donut({ items, onPick, active, format = formatMoney, centerLabel = "Total", max = 7 }: {
  items: Slice[];
  onPick?: (key: string) => void;
  active?: string;
  format?: (n: number) => string;
  centerLabel?: string;
  max?: number;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const sorted = [...items].filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const shown: Slice[] = sorted.slice(0, max).map((s, i) => ({ ...s, color: s.color ?? CATEGORY_COLORS[i % CATEGORY_COLORS.length] }));
  const rest = sorted.slice(max);
  if (rest.length) shown.push({ key: "__other", label: `Other (${rest.length})`, value: rest.reduce((s, r) => s + r.value, 0), color: "#cbd5e1" });
  const total = shown.reduce((s, i) => s + i.value, 0);
  if (total <= 0) return <p className="p-8 text-center text-body-sm text-on-surface-variant">Nothing to show.</p>;

  const R = 40;
  const C = 2 * Math.PI * R;
  const focus = hover ?? active ?? null;
  const focused = shown.find((s) => s.key === focus);
  const arcs: (Slice & { dash: number; offset: number })[] = [];
  let acc = 0;
  for (const s of shown) {
    arcs.push({ ...s, dash: (s.value / total) * C, offset: acc });
    acc += (s.value / total) * C;
  }
  const pickable = (k: string) => Boolean(onPick) && k !== "__other";

  return (
    <div className="p-4 flex flex-col sm:flex-row xl:flex-col 2xl:flex-row items-center gap-4">
      <div className="relative w-44 h-44 shrink-0">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx="50" cy="50" r={R} fill="none" stroke="#f1f5f9" strokeWidth="14" />
          {arcs.map((a) => (
            <circle
              key={a.key}
              cx="50"
              cy="50"
              r={R}
              fill="none"
              stroke={a.color}
              strokeWidth={focus === a.key ? 17 : 14}
              strokeDasharray={`${Math.max(0, a.dash - 0.6)} ${C}`}
              strokeDashoffset={-a.offset}
              opacity={focus && focus !== a.key ? 0.35 : 1}
              className={`transition-all ${pickable(a.key) ? "cursor-pointer" : ""}`}
              onMouseEnter={() => setHover(a.key)}
              onMouseLeave={() => setHover(null)}
              onClick={() => pickable(a.key) && onPick?.(a.key)}
            >
              <title>{`${a.label}: ${format(a.value)} (${((a.value / total) * 100).toFixed(1)}%)`}</title>
            </circle>
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-6">
          <span className="text-[10px] uppercase font-bold text-outline tracking-wider truncate max-w-full">{focused ? focused.label : centerLabel}</span>
          <span className="text-body-sm font-bold text-primary tabular-nums">{compactMoneyOr(format, focused ? focused.value : total)}</span>
          {focused && <span className="text-[11px] text-on-surface-variant tabular-nums">{((focused.value / total) * 100).toFixed(1)}%</span>}
        </div>
      </div>
      <ul className="w-full space-y-1 min-w-0">
        {shown.map((s) => (
          <li key={s.key}>
            <button
              type="button"
              disabled={!pickable(s.key)}
              onMouseEnter={() => setHover(s.key)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onPick?.(s.key)}
              className={`w-full flex items-center gap-2 px-2 py-1 rounded-md text-[12px] text-left transition-colors ${
                active === s.key ? "bg-primary-fixed/50" : "hover:bg-surface-container-low"
              } disabled:cursor-default`}
            >
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: s.color }} />
              <span className="flex-1 truncate font-bold text-primary">{s.label}</span>
              <span className="tabular-nums text-on-surface-variant">{((s.value / total) * 100).toFixed(1)}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const compactMoneyOr = (format: (n: number) => string, n: number) => (format === formatMoney ? compactMoney(n) : format(n));

/**
 * A rate as a coloured pill. `good` and `bad` are thresholds; `higherIsBetter` decides the direction
 * (margins: higher is better; failure rates: lower is better).
 */
export function RatePill({ value, good, bad, higherIsBetter = true }: { value: number | null | undefined; good: number; bad: number; higherIsBetter?: boolean }) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return <span className="text-outline">—</span>;
  const v = Number(value);
  const isGood = higherIsBetter ? v >= good : v <= good;
  const isBad = higherIsBetter ? v < bad : v >= bad;
  const cls = isBad ? "bg-[#FFEBEE] text-[#C62828]" : isGood ? "bg-[#E8F5E9] text-[#2E7D32]" : "bg-[#FFF3E0] text-[#B26A00]";
  return <span className={`inline-block px-1.5 py-0.5 rounded text-[11px] font-bold tabular-nums ${cls}`}>{v.toFixed(2)}%</span>;
}
