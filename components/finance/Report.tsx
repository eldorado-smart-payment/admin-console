"use client";

import { useState } from "react";
import { ShareBar } from "@/components/finance/charts";
import { Icon } from "@/components/ui/Icon";
import { DataTable, Panel, StatCard, TextField, type Column } from "@/components/ui/kit";
import { formatMetric, isCountKey, isRateKey, labelize, toNumber } from "@/lib/format";
import { PRESETS, matchPreset, presetRange, rangeLabel, type Range } from "@/lib/period";
import type { MetricRow, Period } from "@/lib/staffApi";

/** Dimension columns (what a row is grouped by) go first and are shown as text. */
const DIMENSIONS = ["period", "date", "day", "month", "provider", "channel", "direction", "account_role", "category", "biller"];

export function DateRangeFields({ from, to, onChange }: {
  from: string;
  to: string;
  onChange: (key: "from" | "to", value: string) => void;
}) {
  return (
    <>
      <TextField label="From" type="date" value={from} onChange={(v) => onChange("from", v)} className="w-40" />
      <TextField label="To" type="date" value={to} onChange={(v) => onChange("to", v)} className="w-40" />
    </>
  );
}

/** Quick presets (today, last 7 days, month to date…) plus a custom from/to. */
export function PeriodPicker({ from, to, onChange }: { from: string; to: string; onChange: (r: Range) => void }) {
  const active = from && to ? matchPreset({ from, to }) : null;
  return (
    <div className="flex flex-col gap-2 w-full">
      <div className="flex gap-1 overflow-x-auto pb-0.5" role="group" aria-label="Period">
        {PRESETS.map((p) => (
          <button
            key={p.value}
            type="button"
            onClick={() => onChange(presetRange(p.value))}
            aria-pressed={active === p.value}
            className={`px-2.5 py-1 rounded-full text-[12px] font-bold whitespace-nowrap border transition-colors ${
              active === p.value
                ? "bg-primary text-on-primary border-primary"
                : "border-outline-variant text-on-surface-variant hover:border-primary hover:text-primary"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3 max-sm:*:w-full">
        <DateRangeFields from={from} to={to} onChange={(k, v) => onChange({ from: k === "from" ? v : from, to: k === "to" ? v : to })} />
        {from && to && (
          <span className="pb-2 text-[12px] text-on-surface-variant">
            <Icon name="date_range" className="text-[14px] align-middle mr-1" />
            {rangeLabel({ from, to })}
          </span>
        )}
      </div>
    </div>
  );
}

export function PeriodNote({ period }: { period?: Period | null }) {
  if (!period) return null;
  return (
    <p className="text-body-sm text-on-surface-variant">
      Period: <span className="font-bold text-primary">{period.from}</span> to <span className="font-bold text-primary">{period.to}</span>
    </p>
  );
}

/** Columns for metric rows, derived from the keys present (group_by changes the dimension columns). */
export function metricColumns(rows: MetricRow[], omit: string[] = []): Column<MetricRow>[] {
  const keys: string[] = [];
  for (const row of rows.slice(0, 20)) {
    for (const k of Object.keys(row)) {
      if (!keys.includes(k) && !omit.includes(k) && (typeof row[k] !== "object" || row[k] === null)) keys.push(k);
    }
  }
  const dims = DIMENSIONS.filter((d) => keys.includes(d));
  const rest = keys.filter((k) => !DIMENSIONS.includes(k));
  return [
    ...dims.map((k) => ({
      key: k,
      header: labelize(k),
      className: "whitespace-nowrap font-bold text-primary",
      render: (r: MetricRow) => (r[k] === null || r[k] === "" ? "—" : String(r[k])),
    })),
    ...rest.map((k) => ({
      key: k,
      header: labelize(k),
      align: "right" as const,
      className: "whitespace-nowrap tabular-nums",
      render: (r: MetricRow) => formatMetric(k, r[k]),
    })),
  ];
}

/** Headline figures first, then every other total in a compact grid. */
export function TotalsGrid({ totals, headline }: { totals: MetricRow; headline: string[] }) {
  const negativeIsBad = new Set(["net_profit", "gross_profit", "retained_after_remittance", "variance"]);
  const tone = (k: string) => {
    const v = Number(totals[k]);
    if (negativeIsBad.has(k) && v < 0) return "bad" as const;
    if (k === "settlement_variance" && v !== 0) return "bad" as const;
    if ((k === "unknown_cost_count" || k === "unsettled_count") && v > 0) return "warn" as const;
    return undefined;
  };
  const others = Object.keys(totals).filter((k) => !headline.includes(k) && (typeof totals[k] !== "object" || totals[k] === null));
  const nested = Object.keys(totals).filter((k) => typeof totals[k] === "object" && totals[k] !== null);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {headline.filter((k) => k in totals).map((k) => (
          <StatCard key={k} label={labelize(k)} value={formatMetric(k, totals[k])} tone={tone(k)} />
        ))}
      </div>
      {(others.length > 0 || nested.length > 0) && (
        <Panel title="All totals">
          <dl className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-x-4 gap-y-3 p-4">
            {others.map((k) => (
              <div key={k}>
                <dt className="text-[10px] font-bold text-outline uppercase">{labelize(k)}</dt>
                <dd className={`text-body-sm tabular-nums ${tone(k) === "bad" ? "text-error font-bold" : "text-on-surface"}`}>
                  {formatMetric(k, totals[k])}
                </dd>
              </div>
            ))}
            {nested.map((k) => (
              <div key={k} className="col-span-2">
                <dt className="text-[10px] font-bold text-outline uppercase">{labelize(k)}</dt>
                <dd className="text-body-sm">
                  {Object.entries(totals[k] as Record<string, number>).length === 0
                    ? "None"
                    : Object.entries(totals[k] as Record<string, number>)
                        .map(([name, n]) => `${labelize(name)}: ${n}`)
                        .join(" · ")}
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
      )}
    </div>
  );
}

/** Money columns worth a share bar: the main flows and results. */
const SHARE_KEYS = new Set(["gross", "total_spent", "revenue", "net_profit", "gross_collected", "amount", "customer_paid"]);

/**
 * A breakdown table you can sort by any column (click a header), with share-of-total bars on
 * the main money columns so the biggest contributors stand out.
 */
export function BreakdownTable({ rows, loading, error, title = "Breakdown", actions, onRowClick }: {
  rows: MetricRow[];
  loading?: boolean;
  error?: string | null;
  title?: string;
  actions?: React.ReactNode;
  onRowClick?: (row: MetricRow) => void;
}) {
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  const base = metricColumns(rows);
  const totals: Record<string, number> = {};
  for (const c of base) {
    if (!SHARE_KEYS.has(c.key)) continue;
    totals[c.key] = rows.reduce((sum, r) => sum + Math.max(0, toNumber(r[c.key]) ?? 0), 0);
  }
  const columns: Column<MetricRow>[] = base.map((c) => ({
    ...c,
    header: (
      <button
        type="button"
        className="inline-flex items-center gap-0.5 uppercase hover:underline"
        onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, desc: !s.desc } : { key: c.key, desc: c.align === "right" }))}
        title="Sort by this column"
      >
        {c.header}
        <Icon
          name={sort?.key === c.key ? (sort.desc ? "arrow_downward" : "arrow_upward") : "unfold_more"}
          className={`text-[13px] ${sort?.key === c.key ? "" : "opacity-50"}`}
        />
      </button>
    ),
    render: SHARE_KEYS.has(c.key)
      ? (r: MetricRow) => (
          <ShareBar value={toNumber(r[c.key]) ?? 0} total={totals[c.key]}>
            <span className={c.key === "net_profit" && (toNumber(r[c.key]) ?? 0) < 0 ? "text-error font-bold" : ""}>{formatMetric(c.key, r[c.key])}</span>
          </ShareBar>
        )
      : c.render,
  }));

  const sorted = sort
    ? [...rows].sort((a, b) => {
        const x = a[sort.key];
        const y = b[sort.key];
        const nx = toNumber(x);
        const ny = toNumber(y);
        const cmp = nx !== null && ny !== null ? nx - ny : String(x ?? "").localeCompare(String(y ?? ""));
        return sort.desc ? -cmp : cmp;
      })
    : rows;

  return (
    <Panel
      title={title}
      actions={
        <>
          {rows.length > 0 && <span className="text-[11px] text-outline">{rows.length} row{rows.length === 1 ? "" : "s"} · click a header to sort</span>}
          {actions}
        </>
      }
    >
      <DataTable
        columns={columns}
        rows={sorted}
        rowKey={(_, i) => i}
        loading={loading}
        error={error}
        empty="No activity in this period."
        onRowClick={onRowClick}
      />
    </Panel>
  );
}

/** Rate or count formatting, re-exported for pages that pick their own metrics. */
export const metricKind = (k: string) => (isRateKey(k) ? "rate" : isCountKey(k) ? "count" : "money");
