"use client";

import { Tag } from "@/components/ui/kit";
import { formatDateTime, formatMoney, toNumber } from "@/lib/format";
import type { ProviderBalance, ProviderBalanceAccount, ProviderInfo } from "@/lib/staffApi";

const BALANCE_LABEL: Record<ProviderBalance["status"], string> = {
  live: "Live",
  cached: "Cached",
  unavailable: "Unavailable",
  not_supported: "No balance API",
};
const BALANCE_TONE = { live: "green", cached: "blue", unavailable: "red", not_supported: "grey" } as const;

/** NGN as ₦; other currencies (USD, units, emails) as "12.50 USD". */
export function formatAmount(value: unknown, currency: string): string {
  if (value === null || value === undefined) return "—";
  if (currency === "NGN") return formatMoney(value);
  const n = toNumber(value);
  if (n === null) return String(value);
  const digits = currency === "units" || currency === "emails" ? 0 : 2;
  return `${n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${currency}`;
}

export function BalanceStatusTag({ balance }: { balance: ProviderBalance | null }) {
  if (!balance) return <Tag tone="grey">Not checked</Tag>;
  return <Tag tone={BALANCE_TONE[balance.status]}>{BALANCE_LABEL[balance.status]}</Tag>;
}

export function AccountLine({ a }: { a: ProviderBalanceAccount }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-outline">
        {a.label}
        {a.account ? ` · ${a.account}` : ""}
      </p>
      <p className="font-bold tabular-nums text-primary break-words">{formatAmount(a.available, a.currency)}</p>
      {a.ledger != null && <p className="text-[11px] text-on-surface-variant tabular-nums">Ledger {formatAmount(a.ledger, a.currency)}</p>}
      {a.limit != null && (
        <p className="text-[11px] text-on-surface-variant tabular-nums">
          {formatAmount(a.used, a.currency)} used of {formatAmount(a.limit, a.currency)}
        </p>
      )}
    </div>
  );
}

/** The balance block: accounts, or the reason there are none. */
export function BalanceSummary({ balance }: { balance: ProviderBalance | null }) {
  if (!balance) return <p className="text-body-sm text-outline">Not checked yet.</p>;
  return (
    <div className="space-y-2">
      {balance.accounts.map((a, i) => <AccountLine key={`${a.label}:${i}`} a={a} />)}
      {balance.status === "unavailable" && <p className="text-[12px] text-error">{balance.error || "Could not read the balance"}</p>}
      {balance.status === "not_supported" && balance.note && <p className="text-[12px] text-on-surface-variant">{balance.note}</p>}
      {balance.checked_at && <p className="text-[10px] text-outline">Checked {formatDateTime(balance.checked_at)}</p>}
    </div>
  );
}

export function ProviderStatusTags({ p }: { p: Pick<ProviderInfo, "in_use" | "configured" | "messaging"> }) {
  return (
    <div className="flex flex-wrap gap-1">
      {p.in_use ? <Tag tone="green">In use</Tag> : <Tag tone="grey">Not in use</Tag>}
      {p.in_use && (p.configured ? <Tag tone="green">Configured</Tag> : <Tag tone="red">Not configured</Tag>)}
      {p.messaging?.in_cooldown && <Tag tone="amber">In cooldown</Tag>}
      {p.messaging && p.messaging.position_in_failover != null && <Tag tone="blue">Failover #{p.messaging.position_in_failover}</Tag>}
    </div>
  );
}
