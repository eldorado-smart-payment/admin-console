"use client";

import { useState } from "react";
import { BreakdownTable, PeriodPicker } from "@/components/finance/Report";
import { SERIES_COLORS, TrendChart, countFormat, type Series } from "@/components/finance/charts";
import { num } from "@/components/finance/overview";
import { Alert, ExportButtons, FilterBar, Loading, PageHeader, Panel, SelectField, StatCard, monthToDate } from "@/components/ui/kit";
import { formatMoney, labelize } from "@/lib/format";
import { eachDay, rangeLabel } from "@/lib/period";
import { CHANNELS, DIRECTIONS, PROVIDERS, TREND_PATH, exportFile, getFinanceTrend, type MetricRow } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const METRICS = [
  { key: "net_profit", label: "Net profit", color: SERIES_COLORS.green },
  { key: "customer_fee", label: "Customer fees", color: SERIES_COLORS.navy },
  { key: "provider_commission", label: "Provider commission", color: SERIES_COLORS.blue },
  { key: "provider_cost", label: "Provider cost", color: SERIES_COLORS.red },
  { key: "cashback_cost", label: "Cashback", color: SERIES_COLORS.purple },
  { key: "gross", label: "Gross volume", color: SERIES_COLORS.gold },
  { key: "unsettled_amount", label: "Unsettled", color: SERIES_COLORS.red },
  { key: "count", label: "Transactions", color: SERIES_COLORS.navy },
] as const;
type MetricKey = (typeof METRICS)[number]["key"];

const SUMMED = ["count", "gross", "customer_fee", "provider_cost", "provider_commission", "stamp_duty", "cashback_cost", "agent_commission", "net_profit", "settled_amount", "unsettled_amount", "reversed_count", "reversed_amount"];

export default function FinanceTrendPage() {
  const { filters, set, reset } = useFilters({ ...monthToDate(), provider: "", channel: "", direction: "" });
  const [picked, setPicked] = useState<MetricKey[]>(["net_profit", "customer_fee", "provider_cost"]);
  const query = { from: filters.from, to: filters.to, provider: filters.provider };
  const { data, loading, error } = useApi(() => getFinanceTrend(query), `fa:trend:${JSON.stringify(query)}`);

  // The endpoint filters by provider; channel and direction are narrowed here.
  const rows = (data ?? []).filter(
    (r) => (!filters.channel || r.channel === filters.channel) && (!filters.direction || r.direction === filters.direction),
  );
  const byDay = new Map<string, Record<string, number>>();
  for (const r of rows) {
    const d = String(r.date ?? "").slice(0, 10);
    const acc = byDay.get(d) ?? {};
    for (const k of SUMMED) acc[k] = (acc[k] ?? 0) + num(r, k);
    byDay.set(d, acc);
  }
  const days = eachDay({ from: filters.from, to: filters.to });
  const daily: MetricRow[] = days.filter((d) => byDay.has(d)).map((d) => ({ date: d, ...byDay.get(d) }));
  const total = (k: string) => days.reduce((s, d) => s + (byDay.get(d)?.[k] ?? 0), 0);
  const best = days.reduce<{ day: string; v: number } | null>((b, d) => {
    const v = byDay.get(d)?.net_profit ?? 0;
    return !b || v > b.v ? { day: d, v } : b;
  }, null);

  const onlyCount = picked.length > 0 && picked.every((k) => k === "count");
  const series: Series[] = METRICS.filter((m) => picked.includes(m.key) && (m.key === "count") === onlyCount).map((m) => ({
    key: m.key,
    label: m.label,
    color: m.color,
    values: days.map((d) => byDay.get(d)?.[m.key] ?? 0),
  }));

  const toggle = (k: MetricKey) =>
    setPicked((cur) => {
      if (cur.includes(k)) return cur.filter((x) => x !== k);
      // Counts and naira don't share an axis: picking one kind clears the other.
      return k === "count" ? ["count"] : [...cur.filter((x) => x !== "count"), k];
    });

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Daily trend"]}
        title="Daily trend"
        description="The nightly daily summary, one row per date, provider, channel and direction. Today fills in after tonight's rebuild; use the overview for live figures."
        actions={<ExportButtons onExport={(fmt) => exportFile(TREND_PATH, query, fmt, "finance-daily-trend")} />}
      />
      <FilterBar onReset={reset}>
        <PeriodPicker from={filters.from} to={filters.to} onChange={(r) => { set("from", r.from); set("to", r.to); }} />
        <SelectField label="Provider" value={filters.provider} onChange={(v) => set("provider", v)} options={PROVIDERS} className="w-36" />
        <SelectField label="Channel" value={filters.channel} onChange={(v) => set("channel", v)} options={CHANNELS} />
        <SelectField label="Direction" value={filters.direction} onChange={(v) => set("direction", v)} options={DIRECTIONS} className="w-32" />
      </FilterBar>

      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : !data ? (
        <Loading />
      ) : (
        <div className={`space-y-4 sm:space-y-6 ${loading ? "opacity-70" : ""}`}>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Net profit" value={formatMoney(total("net_profit"))} tone={total("net_profit") < 0 ? "bad" : undefined} sub={rangeLabel({ from: filters.from, to: filters.to })} />
            <StatCard label="Average per day" value={formatMoney(daily.length ? total("net_profit") / daily.length : 0)} sub={`${daily.length} day${daily.length === 1 ? "" : "s"} with activity`} />
            <StatCard label="Best day" value={best && best.v ? formatMoney(best.v) : "—"} sub={best && best.v ? best.day : undefined} />
            <StatCard label="Transactions" value={countFormat(total("count"))} sub={`${countFormat(total("reversed_count"))} reversed`} />
          </div>

          <Panel title="Chart">
            <div className="px-4 pt-3 flex flex-wrap gap-1.5" role="group" aria-label="Metrics to chart">
              {METRICS.map((m) => {
                const on = picked.includes(m.key);
                return (
                  <button
                    key={m.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(m.key)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-bold border transition-colors ${
                      on ? "bg-surface-container-low border-primary text-primary" : "border-outline-variant text-outline hover:text-primary"
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: on ? m.color : "#cbd5e1" }} /> {m.label}
                  </button>
                );
              })}
            </div>
            <TrendChart days={days} series={series} format={onlyCount ? countFormat : formatMoney} height={260} empty="Pick a metric, or there's no activity in this period." />
          </Panel>

          <BreakdownTable title="Totals per day" rows={daily} />
          <BreakdownTable title="Daily rows (provider, channel, direction)" rows={rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "id" && k !== "updated_at")))} />
          {(filters.channel || filters.direction) && (
            <p className="text-[11px] text-outline">
              Narrowed to {[filters.channel && labelize(filters.channel), filters.direction].filter(Boolean).join(" · ")}. The export includes every channel and direction.
            </p>
          )}
        </div>
      )}
    </>
  );
}
