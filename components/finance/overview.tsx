"use client";

/** Pieces of the finance audit overview: audit checks, profit bridge steps and the float position. */
import Link from "next/link";
import { useState } from "react";
import { type BridgeStep } from "@/components/finance/charts";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, Loading, Panel } from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney, labelize, toNumber } from "@/lib/format";
import { getFloatPosition, type FloatPosition, type MetricRow } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

export const num = (row: MetricRow | null | undefined, k: string) => toNumber(row?.[k]) ?? 0;

/** From what customers paid us to what we kept, in the order the money is earned and spent. */
export function bridgeSteps(t: MetricRow): BridgeStep[] {
  const steps: BridgeStep[] = [
    { label: "Customer fees", value: num(t, "customer_fee"), kind: "start", hint: "Fees charged to customers" },
    { label: "Provider commission", value: num(t, "provider_commission"), kind: "add", hint: "Commission providers paid us, e.g. on bills" },
    { label: "Revenue", value: num(t, "revenue"), kind: "total" },
    { label: "Provider cost", value: num(t, "provider_cost"), kind: "less", hint: "What providers charged us" },
    { label: "Gross profit", value: num(t, "gross_profit"), kind: "total" },
    { label: "Cashback", value: num(t, "cashback_cost"), kind: "less" },
    { label: "Agent commission", value: num(t, "agent_commission"), kind: "less" },
    { label: "Net profit", value: num(t, "net_profit"), kind: "total" },
  ];
  // Hide zero-value adjustments so the bridge only shows what actually moved money.
  return steps.filter((s) => s.kind === "start" || s.kind === "total" || s.value !== 0);
}

export type CheckStatus = "ok" | "warn" | "bad" | "info";
export type Check = {
  key: string;
  status: CheckStatus;
  title: string;
  detail: string;
  href?: string;
  /** In-page action instead of a link, e.g. switch a dashboard tab with a filter applied. */
  onClick?: () => void;
  action?: string;
};

/** The questions an auditor asks first, answered from the report totals and the float position. */
export function auditChecks(t: MetricRow, float: FloatPosition | null, openExceptions: number | null): Check[] {
  const checks: Check[] = [];

  if (float) {
    const variance = toNumber(float.variance) ?? 0;
    checks.push(
      variance < 0
        ? { key: "float", status: "bad", title: "Customer funds not covered", detail: `Provider balances are ${formatMoney(-variance)} short of what we owe customers.`, href: "#float", action: "See float" }
        : { key: "float", status: "ok", title: "Customer funds covered", detail: `${formatMoney(variance)} above what we owe customers.`, href: "#float", action: "See float" },
    );
  }

  if (openExceptions !== null) {
    checks.push(
      openExceptions > 0
        ? { key: "exceptions", status: "warn", title: `${formatCount(openExceptions)} open reconciliation exception${openExceptions === 1 ? "" : "s"}`, detail: "Mismatches between our records and provider statements waiting for review.", href: "/finance/exceptions", action: "Review" }
        : { key: "exceptions", status: "ok", title: "No open exceptions", detail: "Every reconciliation mismatch has been resolved." },
    );
  }

  const unsettled = num(t, "unsettled_count");
  checks.push(
    unsettled > 0
      ? { key: "unsettled", status: "warn", title: `${formatCount(unsettled)} unsettled`, detail: `${formatMoney(num(t, "unsettled_amount"))} not yet matched to a provider settlement.`, href: "/finance/settlements", action: "Settlements" }
      : { key: "unsettled", status: "ok", title: "Everything settled", detail: "All transactions in the period are matched to a settlement." },
  );

  const unknown = num(t, "unknown_cost_count");
  checks.push(
    unknown > 0
      ? { key: "unknown_cost", status: "warn", title: `${formatCount(unknown)} with unknown provider cost`, detail: "Profit for these is estimated until the cost is known. Filter the journal by cost source.", href: "/finance/journal", action: "Journal" }
      : { key: "unknown_cost", status: "ok", title: "All provider costs known", detail: "Profit figures don't rely on estimates." },
  );

  const net = num(t, "net_profit");
  if (net < 0) checks.push({ key: "loss", status: "bad", title: "Net loss in this period", detail: `We lost ${formatMoney(-net)}. Check the bridge for the biggest cost.` });

  const pending = num(t, "pending_count");
  if (pending > 0) checks.push({ key: "pending", status: "info", title: `${formatCount(pending)} pending`, detail: `${formatMoney(num(t, "pending_amount"))} still in flight. Pending items carry no fees or profit yet.` });

  const reversed = num(t, "reversed_count");
  if (reversed > 0) checks.push({ key: "reversed", status: "info", title: `${formatCount(reversed)} reversed`, detail: `${formatMoney(num(t, "reversed_amount"))} returned to customers.`, href: "/finance/journal", action: "Journal" });

  return checks;
}

const STATUS = {
  ok: { icon: "check_circle", cls: "text-[#2E7D32]", ring: "bg-[#E8F5E9]" },
  warn: { icon: "warning", cls: "text-[#B26A00]", ring: "bg-[#FFF3E0]" },
  bad: { icon: "error", cls: "text-[#C62828]", ring: "bg-[#FFEBEE]" },
  info: { icon: "info", cls: "text-[#1565C0]", ring: "bg-[#E3F2FD]" },
} as const;

export function AuditChecks({ checks, loading, title = "Audit checks" }: { checks: Check[]; loading?: boolean; title?: string }) {
  const scored = checks.filter((c) => c.status !== "info");
  const passed = scored.filter((c) => c.status === "ok").length;
  const worst = checks.some((c) => c.status === "bad") ? "bad" : checks.some((c) => c.status === "warn") ? "warn" : "ok";
  return (
    <Panel
      title={title}
      actions={
        scored.length > 0 && (
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${STATUS[worst].ring} ${STATUS[worst].cls}`}>
            {passed} of {scored.length} passed
          </span>
        )
      }
    >
      {loading && checks.length === 0 ? (
        <Loading />
      ) : (
        <ul className="divide-y divide-outline-variant">
          {checks.map((c) => (
            <li key={c.key} className="px-4 py-3 flex gap-3">
              <span className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center ${STATUS[c.status].ring}`}>
                <Icon name={STATUS[c.status].icon} className={`text-[18px] ${STATUS[c.status].cls}`} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-body-sm font-bold text-primary">{c.title}</p>
                <p className="text-[12px] text-on-surface-variant">{c.detail}</p>
              </div>
              {c.onClick ? (
                <button type="button" onClick={c.onClick} className="self-center text-[12px] font-bold text-secondary hover:underline whitespace-nowrap">
                  {c.action ?? "Open"} →
                </button>
              ) : (
                c.href && (
                  <Link href={c.href} className="self-center text-[12px] font-bold text-secondary hover:underline whitespace-nowrap">
                    {c.action ?? "Open"} →
                  </Link>
                )
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function FloatPositionPanel() {
  const { data, loading, error, reload } = useApi(getFloatPosition, "float-position");
  return (
    <div id="float" className="scroll-mt-4">
      <Panel
        title="Float position"
        actions={
          <button className="inline-flex items-center gap-1 text-secondary font-bold text-label-md hover:underline" onClick={reload}>
            <Icon name="refresh" className="text-[16px]" /> Refresh
          </button>
        }
      >
        {error ? (
          <div className="p-4"><Alert tone="error">{error}</Alert></div>
        ) : loading && !data ? (
          <Loading />
        ) : data ? (
          <FloatPositionBody data={data} />
        ) : null}
      </Panel>
    </div>
  );
}

function FloatPositionBody({ data }: { data: FloatPosition }) {
  const held = toNumber(data.provider_total) ?? 0;
  const liability = data.customer_liability;
  const owed = toNumber(liability.total) ?? 0;
  const variance = toNumber(data.variance) ?? 0;
  const coverage = owed > 0 ? (held / owed) * 100 : null;
  const scale = Math.max(held, owed, 1);
  const short = variance < 0;

  return (
    <div className="p-4 space-y-5">
      <div className="grid gap-4 lg:grid-cols-[1fr_16rem] items-center">
        <div className="space-y-3">
          <Bar label="Held at providers" value={held} pct={(held / scale) * 100} color="#1e3a8a" />
          <Bar label="Owed to customers" value={owed} pct={(owed / scale) * 100} color="#c08a00" />
          <p className="text-[11px] text-on-surface-variant">
            Wallets {formatMoney(liability.wallet_ledger_balance)} · pending debits {formatMoney(liability.pending_debits)} · cashback{" "}
            {formatMoney(liability.cashback_balance)}
          </p>
        </div>
        <div className={`rounded-xl p-4 text-center ${short ? "bg-[#FFEBEE]" : "bg-[#E8F5E9]"}`}>
          <p className="text-[10px] uppercase font-bold tracking-wider text-on-surface-variant">Coverage</p>
          <p className={`text-headline-md font-bold tabular-nums ${short ? "text-[#C62828]" : "text-[#2E7D32]"}`}>
            {coverage === null ? "—" : `${coverage.toFixed(1)}%`}
          </p>
          <p className={`text-[12px] font-bold tabular-nums ${short ? "text-[#C62828]" : "text-[#2E7D32]"}`}>
            {short ? `Short ${formatMoney(-variance)}` : `Headroom ${formatMoney(variance)}`}
          </p>
        </div>
      </div>
      <div className="border border-outline-variant rounded-lg overflow-hidden">
        <DataTable
          columns={[
            { key: "provider", header: "Provider", className: "font-bold text-primary" },
            { key: "account_role", header: "Account", render: (b) => labelize(b.account_role) },
            { key: "account_number", header: "Account number", render: (b) => <span className="font-mono">{b.account_number || "—"}</span> },
            { key: "balance", header: "Balance", align: "right", className: "tabular-nums font-bold", render: (b) => formatMoney(b.balance) },
            { key: "taken_at", header: "As of", render: (b) => <StaleTime at={b.taken_at} /> },
          ]}
          rows={data.provider_balances}
          rowKey={(b, i) => `${b.provider}-${b.account_role}-${i}`}
          empty="No provider balance snapshots yet."
        />
      </div>
    </div>
  );
}

function Bar({ label, value, pct, color }: { label: string; value: number; pct: number; color: string }) {
  return (
    <div>
      <div className="flex justify-between text-[12px] mb-1">
        <span className="font-bold text-primary">{label}</span>
        <span className="tabular-nums font-bold">{formatMoney(value)}</span>
      </div>
      <div className="h-3 bg-surface-container rounded-full overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${Math.max(0, pct)}%`, background: color }} />
      </div>
    </div>
  );
}

/** A balance older than a day is flagged, so nobody audits against a stale snapshot. */
function StaleTime({ at }: { at: string }) {
  const [now] = useState(() => Date.now());
  const age = now - new Date(at).getTime();
  const stale = Number.isFinite(age) && age > 86_400_000;
  return (
    <span className={stale ? "text-[#B26A00] font-bold" : ""} title={stale ? "Older than 24 hours" : undefined}>
      {formatDateTime(at)}
      {stale && <Icon name="schedule" className="text-[14px] align-middle ml-1" />}
    </span>
  );
}
