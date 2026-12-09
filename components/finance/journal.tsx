import Link from "next/link";
import { Tag, type Column } from "@/components/ui/kit";
import { formatDateTime, formatMoney, labelize, toNumber } from "@/lib/format";
import type { JournalEntry } from "@/lib/staffApi";

const money = (key: keyof JournalEntry, header: string): Column<JournalEntry> => ({
  key,
  header,
  align: "right",
  className: "tabular-nums whitespace-nowrap",
  render: (e) => formatMoney(e[key]),
});

export function RefCell({ entry }: { entry: Pick<JournalEntry, "id" | "our_reference" | "provider_reference"> }) {
  return (
    <div className="font-mono text-[12px]">
      <Link href={`/finance/journal/${entry.id}`} className="text-primary font-bold hover:underline" onClick={(e) => e.stopPropagation()}>
        {entry.our_reference || `#${entry.id}`}
      </Link>
      {entry.provider_reference && <p className="text-outline truncate max-w-[220px]" title={entry.provider_reference}>{entry.provider_reference}</p>}
    </div>
  );
}

export const journalColumns: Column<JournalEntry>[] = [
  { key: "occurred_at", header: "Occurred", className: "whitespace-nowrap", render: (e) => formatDateTime(e.occurred_at) },
  { key: "ref", header: "Reference", render: (e) => <RefCell entry={e} /> },
  {
    key: "class",
    header: "Provider / channel",
    render: (e) => (
      <div>
        <p className="font-bold">{e.provider}</p>
        <p className="text-[12px] text-outline">
          {labelize(e.channel)}
          {e.category ? ` · ${e.category}` : ""}
        </p>
      </div>
    ),
  },
  { key: "direction", header: "Direction", render: (e) => <Tag value={e.direction} /> },
  { key: "user_email", header: "Customer", render: (e) => e.user_email ?? "—" },
  money("gross_amount", "Gross"),
  money("customer_paid", "Customer paid"),
  money("customer_fee", "Fee"),
  money("provider_cost", "Provider cost"),
  money("net_profit", "Net profit"),
  { key: "status", header: "Status", render: (e) => <Tag value={e.status} /> },
  { key: "settlement_status", header: "Settlement", render: (e) => <Tag value={e.settlement_status} /> },
];

export const interswitchColumns: Column<JournalEntry>[] = [
  { key: "occurred_at", header: "Occurred", className: "whitespace-nowrap", render: (e) => formatDateTime(e.occurred_at) },
  { key: "ref", header: "Reference", render: (e) => <RefCell entry={e} /> },
  { key: "user_email", header: "Customer", render: (e) => e.user_email ?? "—" },
  { key: "status", header: "Status", render: (e) => <Tag value={e.status} /> },
  money("gross_amount", "Charged"),
  money("customer_fee", "Our fee"),
  money("remitted_to_customer", "Credited"),
  {
    key: "provider_cost",
    header: "ISW fee",
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (e) => (
      <span title={`Source: ${e.provider_cost_source}`}>
        {formatMoney(e.provider_cost)}
        <span className="block text-[10px] text-outline">{e.provider_cost_source}</span>
      </span>
    ),
  },
  money("expected_settlement", "Expected settlement"),
  {
    key: "settlement",
    header: "Settlement",
    render: (e) => (
      <div>
        <Tag value={e.settlement_status} />
        {e.settled_amount != null && <p className="text-[11px] tabular-nums mt-0.5">{formatMoney(e.settled_amount)}</p>}
      </div>
    ),
  },
  money("net_profit", "Net profit"),
];

/**
 * The provider's own figure for its charge. On a bank transfer we book 9PSB's fixed
 * ₦10.75 (cost source `fixed`); a different reported figure raises a fee_mismatch exception.
 */
export function ReportedFee({ entry }: { entry: Pick<JournalEntry, "reported_provider_fee" | "provider_cost" | "provider_cost_source"> }) {
  const reported = entry.reported_provider_fee;
  if (reported === null || reported === undefined) return <span className="text-outline">Not reported</span>;
  const differs = Math.abs((toNumber(reported) ?? 0) - (toNumber(entry.provider_cost) ?? 0)) >= 0.01;
  return differs ? (
    <span className="text-[#B26A00] font-bold" title={`We booked ${formatMoney(entry.provider_cost)} (${entry.provider_cost_source})`}>
      {formatMoney(reported)} <span className="font-normal text-[11px]">≠ {formatMoney(entry.provider_cost)} booked</span>
    </span>
  ) : (
    <span>{formatMoney(reported)}</span>
  );
}
