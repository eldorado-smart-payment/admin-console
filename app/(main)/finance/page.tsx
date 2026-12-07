"use client";

import { useState } from "react";
import { BreakdownTable, PeriodPicker } from "@/components/finance/Report";
import { KpiCard, ProfitBridge, RankBars, SERIES_COLORS, TrendChart, countFormat, type Series } from "@/components/finance/charts";
import { AuditChecks, FloatPositionPanel, auditChecks, bridgeSteps, num } from "@/components/finance/overview";
import { Segments } from "@/components/hubs/parts";
import { Alert, ExportButtons, FilterBar, Loading, PageHeader, Panel, SelectField, monthToDate } from "@/components/ui/kit";
import { formatMoney, formatPercent, labelize } from "@/lib/format";
import { change, eachDay, previousRange, rangeLabel } from "@/lib/period";
import {
  CHANNELS, DIRECTIONS, PROVIDERS, SUMMARY_PATH, exportFile, getFinanceSummary, getFloatPosition, listExceptions,
  type MetricRow,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const GROUP_BY = [
  { value: "provider", label: "Provider" },
  { value: "channel", label: "Channel" },
  { value: "direction", label: "Direction" },
  { value: "account_role", label: "Account" },
  { value: "month", label: "Month" },
] as const;
type GroupBy = (typeof GROUP_BY)[number]["value"];

type ChartView = "earnings" | "volume" | "count";
const CHART_SERIES: Record<ChartView, { key: string; label: string; color: string }[]> = {
  earnings: [
    { key: "revenue", label: "Revenue", color: SERIES_COLORS.navy },
    { key: "provider_cost", label: "Provider cost", color: SERIES_COLORS.red },
    { key: "net_profit", label: "Net profit", color: SERIES_COLORS.green },
  ],
  volume: [
    { key: "gross", label: "Gross", color: SERIES_COLORS.navy },
    { key: "inflow", label: "Inflow", color: SERIES_COLORS.green },
    { key: "outflow", label: "Outflow", color: SERIES_COLORS.gold },
  ],
  count: [
    { key: "count", label: "Transactions", color: SERIES_COLORS.navy },
    { key: "reversed_count", label: "Reversed", color: SERIES_COLORS.red },
  ],
};

/** Which dimension columns name a row for each grouping. */
const DIM_KEYS: Record<GroupBy, string[]> = {
  provider: ["provider"],
  channel: ["provider", "channel"],
  direction: ["direction"],
  account_role: ["provider", "account_role"],
  month: ["period"],
};

export default function FinanceOverviewPage() {
  const { filters, set, reset } = useFilters({ ...monthToDate(), provider: "", channel: "", direction: "" });
  const [groupBy, setGroupBy] = useState<GroupBy>("provider");
  const [chart, setChart] = useState<ChartView>("earnings");

  const range = { from: filters.from, to: filters.to };
  const prev = previousRange(range);
  const scope = { provider: filters.provider, channel: filters.channel, direction: filters.direction };
  const key = JSON.stringify(filters);

  const current = useApi(() => getFinanceSummary({ ...filters, group_by: groupBy }), `fa:sum:${key}:${groupBy}`);
  const daily = useApi(() => getFinanceSummary({ ...filters, group_by: "day" }), `fa:day:${key}`);
  const previous = useApi(() => getFinanceSummary({ ...prev, ...scope }), `fa:prev:${JSON.stringify({ ...prev, ...scope })}`);
  const float = useApi(() => getFloatPosition().catch(() => null), "float-position:checks");
  const open = useApi(() => listExceptions({ status: "open", page_size: 1 }).then((r) => r.count).catch(() => null), "exceptions:open-count");

  const t = current.data?.totals;
  const p = previous.data?.totals;
  const days = eachDay(range);
  const byDay = new Map((daily.data?.breakdown ?? []).map((r) => [String(r.period ?? "").slice(0, 10), r]));
  const dayValues = (k: string) => days.map((d) => num(byDay.get(d), k));
  const series: Series[] = CHART_SERIES[chart].map((s) => ({ ...s, values: dayValues(s.key) }));
  const vs = `vs ${rangeLabel(prev)}`;

  const kpi = (k: string, label: string, opts: { upIsGood?: boolean; hint?: string; count?: boolean } = {}) =>
    t && (
      <KpiCard
        label={label}
        value={num(t, k)}
        previous={p ? num(p, k) : null}
        pct={p ? change(num(t, k), num(p, k)) : null}
        upIsGood={opts.upIsGood ?? true}
        spark={dayValues(k)}
        hint={opts.hint}
        format={opts.count ? countFormat : formatMoney}
        tone={k === "net_profit" && num(t, k) < 0 ? "bad" : k === "unsettled_amount" && num(t, k) > 0 ? "warn" : undefined}
      />
    );

  const rowLabel = (r: MetricRow) =>
    DIM_KEYS[groupBy].map((d) => (d === "period" ? String(r[d] ?? "").slice(0, 7) : labelize(String(r[d] ?? "—")))).join(" · ");
  const ranked = [...(current.data?.breakdown ?? [])]
    .sort((a, b) => num(b, "net_profit") - num(a, "net_profit"))
    .slice(0, 8)
    .map((r) => ({
      label: rowLabel(r),
      value: num(r, "net_profit"),
      sub: `Revenue ${formatMoney(num(r, "revenue"))} · ${num(r, "revenue") ? `${((num(r, "net_profit") / num(r, "revenue")) * 100).toFixed(1)}% kept` : "no revenue"}`,
    }));

  const takeRate = t && num(t, "gross") ? (num(t, "revenue") / num(t, "gross")) * 100 : null;
  const margin = t && num(t, "revenue") ? (num(t, "net_profit") / num(t, "revenue")) * 100 : null;

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Audit overview"]}
        title="Audit overview"
        description="Money moved, what we earned and kept, and the checks that need attention. Figures are cached for 5 minutes."
        actions={<ExportButtons onExport={(fmt) => exportFile(SUMMARY_PATH, { ...filters, group_by: groupBy }, fmt, `finance-summary-${groupBy}`)} />}
      />

      <FilterBar onReset={reset}>
        <PeriodPicker from={filters.from} to={filters.to} onChange={(r) => { set("from", r.from); set("to", r.to); }} />
        <SelectField label="Provider" value={filters.provider} onChange={(v) => set("provider", v)} options={PROVIDERS} className="w-36" />
        <SelectField label="Channel" value={filters.channel} onChange={(v) => set("channel", v)} options={CHANNELS} />
        <SelectField label="Direction" value={filters.direction} onChange={(v) => set("direction", v)} options={DIRECTIONS} className="w-32" />
      </FilterBar>

      {current.error ? (
        <Alert tone="error">{current.error}</Alert>
      ) : !t ? (
        <Loading label="Loading the audit overview..." />
      ) : (
        <div className={`space-y-4 sm:space-y-6 ${current.loading ? "opacity-70" : ""}`}>
          <p className="text-body-sm text-on-surface-variant">
            <b className="text-primary">{rangeLabel(range)}</b>, compared with <b className="text-primary">{rangeLabel(prev)}</b>
            {(filters.provider || filters.channel || filters.direction) && (
              <> · {[filters.provider, filters.channel && labelize(filters.channel), filters.direction].filter(Boolean).join(" · ")}</>
            )}
          </p>

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {kpi("count", "Transactions", { count: true })}
            {kpi("gross", "Gross volume", { hint: "Total value of money moved" })}
            {kpi("revenue", "Revenue", { hint: "Customer fees plus provider commission" })}
            {kpi("provider_cost", "Provider cost", { upIsGood: false })}
            {kpi("net_profit", "Net profit", { hint: "Revenue less provider cost, cashback and agent commission" })}
            {kpi("unsettled_amount", "Unsettled", { upIsGood: false, hint: "Not yet matched to a provider settlement" })}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-on-surface-variant">
            <span>Take rate <b className="text-primary tabular-nums">{takeRate === null ? "—" : formatPercent(takeRate)}</b> of gross</span>
            <span>Net margin <b className="text-primary tabular-nums">{margin === null ? "—" : formatPercent(margin)}</b> of revenue</span>
            <span>Net inflow <b className="text-primary tabular-nums">{formatMoney(num(t, "net_inflow"))}</b></span>
            <span>Stamp duty collected <b className="text-primary tabular-nums">{formatMoney(num(t, "stamp_duty"))}</b></span>
            <span>VAT <b className="text-primary tabular-nums">{formatMoney(num(t, "vat"))}</b></span>
            <span className="text-outline">Changes are {vs}</span>
          </div>

          <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
            <Panel
              className="xl:col-span-2"
              title="Day by day"
              actions={
                <Segments<ChartView>
                  value={chart}
                  onChange={setChart}
                  options={[
                    { value: "earnings", label: "Earnings" },
                    { value: "volume", label: "Volume" },
                    { value: "count", label: "Count" },
                  ]}
                />
              }
            >
              {daily.error ? (
                <div className="p-4"><Alert tone="error">{daily.error}</Alert></div>
              ) : !daily.data ? (
                <Loading />
              ) : (
                <TrendChart days={days} series={series} format={chart === "count" ? countFormat : formatMoney} height={300} />
              )}
            </Panel>
            <AuditChecks checks={auditChecks(t, float.data ?? null, open.data ?? null)} loading={float.loading || open.loading} />
          </div>

          <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
            <Panel title="Where the money went">
              <p className="px-4 pt-3 text-[12px] text-on-surface-variant">From the fees we charged to what we kept. Hover a step for what it covers.</p>
              <ProfitBridge steps={bridgeSteps(t)} />
            </Panel>
            <Panel
              title={`Net profit by ${GROUP_BY.find((g) => g.value === groupBy)?.label.toLowerCase()}`}
              actions={<Segments<GroupBy> value={groupBy} onChange={setGroupBy} options={[...GROUP_BY]} />}
            >
              <RankBars items={ranked} />
            </Panel>
          </div>

          <BreakdownTable
            title={`Breakdown by ${GROUP_BY.find((g) => g.value === groupBy)?.label.toLowerCase()}`}
            rows={current.data?.breakdown ?? []}
            loading={current.loading}
            onRowClick={(r) => {
              // Drill in: filter by the row's provider, channel or direction.
              if (groupBy === "provider" && r.provider) set("provider", String(r.provider));
              else if (groupBy === "channel" && r.channel) set("channel", String(r.channel));
              else if (groupBy === "direction" && r.direction) set("direction", String(r.direction));
            }}
          />
        </div>
      )}

      <FloatPositionPanel />
    </>
  );
}
