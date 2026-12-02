"use client";

import { DataTable, Panel, StatCard, TextField, type Column } from "@/components/ui/kit";
import { formatMetric, labelize } from "@/lib/format";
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

export function BreakdownTable({ rows, loading, error, title = "Breakdown", actions }: {
  rows: MetricRow[];
  loading?: boolean;
  error?: string | null;
  title?: string;
  actions?: React.ReactNode;
}) {
  return (
    <Panel title={title} actions={actions}>
      <DataTable
        columns={metricColumns(rows)}
        rows={rows}
        rowKey={(_, i) => i}
        loading={loading}
        error={error}
        empty="No activity in this period."
      />
    </Panel>
  );
}
