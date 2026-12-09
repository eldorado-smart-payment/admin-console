"use client";

/**
 * Shared pieces for the Bill, Card Top-up and Transfers hubs (contract §7,
 * "Building the hubs"). Every hub shows the same headline figures from an
 * economics row: customer paid, provider fee, Eldorado commission, net profit.
 */
import { Alert, StatCard, type Column } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { formatCount, formatMoney, formatPercent, labelize } from "@/lib/format";
import { getEconomics, type DateRange, type EconomicsRow } from "@/lib/staffApi";

/** reports/economics/ needs view_financial_audit; null when this user lacks it (403), so hubs can fall back. */
export async function getEconomicsOrNull(q: DateRange & { provider?: string }) {
  try {
    return await getEconomics(q);
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return null;
    throw err;
  }
}

/** Run a hub request; null when this user lacks the permission (403), so the page can explain instead of erroring. */
export async function orNull403<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return null;
    throw err;
  }
}

export function HeadlineCards({ row, providerLabel = "Provider fee", extra }: {
  row: EconomicsRow;
  providerLabel?: string;
  extra?: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <StatCard label="Customer paid" value={formatMoney(row.customer_paid)} sub={`${formatCount(row.count)} completed · ${formatMoney(row.amount)} value`} />
      <StatCard
        label={providerLabel}
        value={formatMoney(row.provider_fee)}
        sub={`${formatPercent(row.provider_fee_rate)} of value${Number(row.vat_on_provider_fee) ? ` · VAT ${formatMoney(row.vat_on_provider_fee)}` : ""}`}
        tone={row.unknown_provider_fee_count > 0 ? "warn" : undefined}
      />
      <StatCard
        label="Eldorado commission"
        value={formatMoney(row.eldorado_commission)}
        sub={`Our share of fees ${formatMoney(row.eldorado_fee)} · provider commission ${formatMoney(row.provider_commission)}`}
      />
      <StatCard
        label="Net profit"
        value={formatMoney(row.net_profit)}
        sub={`Margin ${formatPercent(row.eldorado_margin_rate)}`}
        tone={Number(row.net_profit) < 0 ? "bad" : "good"}
      />
      {extra}
    </div>
  );
}

export function UnknownFeeNote({ row }: { row: EconomicsRow }) {
  if (!row.unknown_provider_fee_count) return null;
  return (
    <Alert tone="warning">
      {formatCount(row.unknown_provider_fee_count)} completed transaction{row.unknown_provider_fee_count === 1 ? " has" : "s have"} no known
      provider fee, so the provider fee is understated. Add a fee schedule in Finance audit → Fee schedules.
    </Alert>
  );
}

export function PendingFailedNote({ row }: { row: EconomicsRow }) {
  if (!row.pending_count && !row.failed_count) return null;
  return (
    <p className="text-[12px] text-on-surface-variant">
      Not counted above: {formatCount(row.pending_count)} pending ({formatMoney(row.pending_amount)}) and {formatCount(row.failed_count)} failed or
      reversed ({formatMoney(row.failed_amount)}).
    </p>
  );
}

type Row = EconomicsRow & Record<string, unknown>;

const money = (key: keyof EconomicsRow, header: string, bold = false): Column<Row> => ({
  key,
  header,
  align: "right",
  className: `tabular-nums whitespace-nowrap ${bold ? "font-bold" : ""}`,
  render: (r) => <span className={bold && Number(r[key]) < 0 ? "text-error" : ""}>{formatMoney(r[key])}</span>,
});

/** Columns for economics rows; `dim` is the row's own label field (provider, biller_type, card_type, route…). */
export function economicsColumns(dim: string, dimLabel: string, opts: { stampDuty?: boolean; cashback?: boolean; agent?: boolean; remittance?: boolean } = {}): Column<Row>[] {
  return [
    {
      key: dim,
      header: dimLabel,
      className: "font-bold text-primary whitespace-nowrap",
      render: (r) => {
        const v = String(r[dim] ?? "");
        return v === "internal_ledger" ? "Internal ledger" : v.includes("_") && v === v.toLowerCase() ? labelize(v) : v || "—";
      },
    },
    { key: "count", header: "Count", align: "right", className: "tabular-nums", render: (r) => formatCount(r.count) },
    money("amount", "Value"),
    money("customer_paid", "Customer paid"),
    money("customer_fee", "Fee charged"),
    money("provider_fee", "Provider's part"),
    money("eldorado_fee", "Our share"),
    money("provider_commission", "Provider commission"),
    ...(opts.remittance ? [money("remittance_due", "Owed to us")] : []),
    ...(opts.stampDuty ? [money("stamp_duty", "Stamp duty")] : []),
    ...(opts.cashback ? [money("cashback_cost", "Cashback")] : []),
    ...(opts.agent ? [money("agent_commission", "Agent commission")] : []),
    money("net_profit", "Net profit", true),
    {
      key: "eldorado_margin_rate",
      header: "Margin",
      align: "right",
      className: "tabular-nums whitespace-nowrap",
      render: (r) => formatPercent(r.eldorado_margin_rate),
    },
    {
      key: "failed",
      header: "Failed",
      align: "right",
      className: "tabular-nums whitespace-nowrap",
      render: (r) => (
        <span className={r.failed_count ? "text-error" : ""}>
          {formatCount(r.failed_count)}
          {r.unknown_provider_fee_count > 0 && (
            <span className="block text-[10px] text-[#EF6C00]" title="Completed with no known provider fee">
              {r.unknown_provider_fee_count} fee unknown
            </span>
          )}
        </span>
      ),
    },
  ];
}

/** A small bar chart for one series per day (or any label). */
export function BarChart({ points, format = formatMoney, label }: {
  points: { label: string; value: number }[];
  format?: (v: number) => string;
  label: string;
}) {
  if (points.length === 0) return <p className="p-6 text-center text-body-sm text-on-surface-variant">No activity in this period.</p>;
  const max = Math.max(1, ...points.map((p) => p.value));
  return (
    <div className="p-4 space-y-2">
      <div className="flex justify-between text-[11px] text-on-surface-variant">
        <span>{label}</span>
        <span className="text-outline">Peak {format(max)}</span>
      </div>
      <div className="overflow-x-auto">
        <div className="flex items-end gap-1 h-40" style={{ minWidth: Math.max(points.length * 14, 240) }}>
          {points.map((p) => (
            <div key={p.label} className="flex-1 h-full flex items-end min-w-[8px]" title={`${p.label}: ${format(p.value)}`}>
              <div className="w-full bg-primary rounded-t-sm" style={{ height: `${Math.max(0, (p.value / max) * 100)}%` }} />
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-between text-[10px] text-outline">
        <span>{points[0].label}</span>
        <span>{points[points.length - 1].label}</span>
      </div>
    </div>
  );
}

/** Segmented control for a hub's sub-views. */
export function Segments<T extends string>({ value, onChange, options }: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="flex gap-1 p-1 bg-surface-container-low rounded-lg w-full sm:w-fit overflow-x-auto">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`px-3 py-1.5 text-label-md font-bold rounded-md whitespace-nowrap ${
            value === o.value ? "bg-primary text-on-primary" : "text-on-surface-variant hover:bg-surface-container"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Pill buttons for a quick filter, e.g. All / Earned / Spent. The value "" means all. */
export function Chips({ label, value, onChange, options }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string; count?: number | null }[];
}) {
  return (
    <div className="flex gap-1 flex-wrap" role="group" aria-label={label}>
      {options.map((c) => (
        <button
          key={c.value || "all"}
          type="button"
          aria-pressed={value === c.value}
          onClick={() => onChange(c.value)}
          className={`px-2.5 py-1 rounded-full text-[12px] font-bold border transition-colors whitespace-nowrap ${
            value === c.value ? "bg-primary text-on-primary border-primary" : "border-outline-variant text-on-surface-variant hover:border-primary"
          }`}
        >
          {c.label}
          {c.count !== undefined && c.count !== null && <span className="ml-1 opacity-70 tabular-nums">{formatCount(c.count)}</span>}
        </button>
      ))}
    </div>
  );
}

/** One bar split into coloured parts, e.g. completed / pending / failed recipients. */
export function StackBar({ parts, format = formatCount }: {
  parts: { key: string; label: string; value: number; color: string; onClick?: () => void }[];
  format?: (n: unknown) => string;
}) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  return (
    <div className="space-y-2">
      <div className="flex h-3 rounded-full overflow-hidden bg-surface-container" role="img" aria-label={parts.map((p) => `${p.label} ${format(p.value)}`).join(", ")}>
        {total > 0 &&
          parts.map((p) =>
            p.value > 0 ? <span key={p.key} className="h-full" style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label}: ${format(p.value)}`} /> : null,
          )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
        {parts.map((p) => {
          const body = (
            <>
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: p.color }} />
              <span className="text-on-surface-variant">{p.label}</span>
              <b className="tabular-nums">{format(p.value)}</b>
              {total > 0 && <span className="text-outline tabular-nums">({((p.value / total) * 100).toFixed(1)}%)</span>}
            </>
          );
          return p.onClick ? (
            <button key={p.key} type="button" onClick={p.onClick} className="inline-flex items-center gap-1.5 hover:underline">{body}</button>
          ) : (
            <span key={p.key} className="inline-flex items-center gap-1.5">{body}</span>
          );
        })}
      </div>
    </div>
  );
}
