"use client";

import { useState } from "react";
import { KpiCard, ShareBar, countFormat } from "@/components/finance/charts";
import { AuditChecks } from "@/components/finance/overview";
import { PeriodNote, PeriodPicker } from "@/components/finance/Report";
import { CustomersList, ENTRY_LABEL, EntriesList, cashbackChecks, txnTypeLabel, type CustomerFocus } from "@/components/hubs/cashback";
import { Segments, StackBar, orNull403 } from "@/components/hubs/parts";
import { Alert, DataTable, FilterBar, Loading, PageHeader, Panel, StatCard, Tag, type Column } from "@/components/ui/kit";
import { formatCount, formatMoney, toNumber } from "@/lib/format";
import { change, presetRange, previousRange, type Range } from "@/lib/period";
import { getCashbackSummary, type CashbackSummary, type CashbackTotals } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

type View = "entries" | "customers";
const n = (v: unknown) => toNumber(v) ?? 0;

export default function CashbackHubPage() {
  const [range, setRange] = useState<Range>(() => presetRange("mtd"));
  const prevRange = previousRange(range);
  const cur = useApi(() => orNull403(() => getCashbackSummary(range)), `cb-summary:${JSON.stringify(range)}`);
  const prev = useApi(() => getCashbackSummary(prevRange).catch(() => null), `cb-summary:${JSON.stringify(prevRange)}`);
  const [view, setView] = useState<View>("entries");
  const [entryType, setEntryType] = useState("");
  const [customer, setCustomer] = useState<CustomerFocus | null>(null);

  const showEntries = (type: string) => {
    setEntryType(type);
    setView("entries");
    document.getElementById("cashback-lists")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const data = cur.data;
  const transactionTypes = data ? [...new Set([...Object.keys(data.rates), ...data.by_transaction_type.map((r) => r.transaction_type)])] : [];

  return (
    <>
      <PageHeader
        crumbs={["Hubs", "Cashback Hub"]}
        title="Cashback Hub"
        description="Which transactions earned customers cashback, how much, and where it went. Read-only."
      />
      <FilterBar>
        <PeriodPicker from={range.from} to={range.to} onChange={setRange} />
      </FilterBar>

      {cur.error ? (
        <Alert tone="error">{cur.error}</Alert>
      ) : data === null && !cur.loading ? (
        <Alert tone="info">The Cashback Hub needs the <b>view cashback ledger entry</b> permission. Ask a superadmin to grant it.</Alert>
      ) : !data ? (
        <Loading label="Loading cashback..." />
      ) : (
        <>
          <div className={`space-y-4 sm:space-y-6 ${cur.loading ? "opacity-60" : ""}`}>
            <PeriodNote period={data.period} />
            <Kpis data={data} prev={prev.data?.totals ?? null} />
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-6">
              <div className="xl:col-span-2">
                <FlowPanel t={data.totals} onPick={showEntries} />
              </div>
              <AuditChecks title="Needs attention" checks={cashbackChecks(data, showEntries)} />
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-6">
              <RatesPanel data={data} />
              <div className="xl:col-span-2">
                <Panel title="By transaction type">
                  <DataTable columns={typeColumns(data.by_transaction_type)} rows={data.by_transaction_type} rowKey={(r) => r.transaction_type} empty="No cashback moved in this period." />
                </Panel>
              </div>
            </div>
          </div>
        </>
      )}

      {data !== null && (
        <div id="cashback-lists" className="space-y-4 scroll-mt-4">
          <Segments<View>
            value={view}
            onChange={setView}
            options={[
              { value: "entries", label: "Ledger" },
              { value: "customers", label: "Customers" },
            ]}
          />
          {view === "entries" ? (
            <EntriesList
              range={range}
              entryType={entryType}
              onEntryType={setEntryType}
              customer={customer}
              onClearCustomer={() => setCustomer(null)}
              transactionTypes={transactionTypes}
            />
          ) : (
            <CustomersList
              range={range}
              onPick={(c) => {
                setCustomer(c);
                setEntryType("");
                setView("entries");
              }}
            />
          )}
        </div>
      )}
    </>
  );
}

function Kpis({ data, prev }: { data: CashbackSummary; prev: CashbackTotals | null }) {
  const t = data.totals;
  const card = (key: keyof CashbackTotals, label: string, opts: { upIsGood?: boolean; hint?: string; count?: boolean } = {}) => (
    <KpiCard
      label={label}
      value={n(t[key])}
      previous={prev ? n(prev[key]) : null}
      pct={prev ? change(n(t[key]), n(prev[key])) : null}
      upIsGood={opts.upIsGood ?? true}
      hint={opts.hint}
      format={opts.count ? countFormat : formatMoney}
    />
  );
  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3">
      {card("earned", "Cashback earned", { hint: `${formatCount(t.earned_count)} awards. A cost to Eldorado, so growth means more given away.` })}
      {card("net_awarded", "Net awarded", { hint: "Earned minus reversed: cashback given that stayed given." })}
      {card("spent", "Cashback spent", { hint: `${formatCount(t.spent_count)} transactions paid partly with cashback.` })}
      {card("reversed", "Reversed", { upIsGood: false, hint: "Awarded cashback taken back because its transaction was reversed." })}
      {card("customers", "Customers", { count: true, hint: "Customers with any cashback movement in the period." })}
      <StatCard
        label="Owed now"
        value={formatMoney(data.outstanding_balance)}
        sub={`Held by ${formatCount(data.customers_with_balance)} customers, whatever the dates`}
        tone="warn"
      />
    </div>
  );
}

/** Earned → spent / reversed / still held, plus the redemption rate. Each figure opens the ledger filtered to it. */
function FlowPanel({ t, onPick }: { t: CashbackTotals; onPick: (type: string) => void }) {
  const earned = n(t.earned);
  const spent = n(t.spent);
  const redemption = earned > 0 ? (spent / earned) * 100 : null;
  const tiles = [
    { type: "earn", label: ENTRY_LABEL.earn, value: earned, sub: `${formatCount(t.earned_count)} awards`, cls: "text-[#2E7D32]" },
    { type: "spend", label: ENTRY_LABEL.spend, value: spent, sub: `${formatCount(t.spent_count)} payments`, cls: "text-[#1565C0]" },
    { type: "refund", label: ENTRY_LABEL.refund, value: n(t.refunded), sub: "Spent, then the payment failed", cls: "text-[#1565C0]" },
    { type: "earn_reversal", label: ENTRY_LABEL.earn_reversal, value: n(t.reversed), sub: `${formatMoney(t.unrecovered)} couldn't be taken back`, cls: "text-[#C62828]" },
  ];
  return (
    <Panel title="Where cashback went" actions={<span className="text-[11px] text-outline">Click a figure to see those movements</span>}>
      <div className="p-4 space-y-5">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {tiles.map((x) => (
            <button
              key={x.type}
              type="button"
              onClick={() => onPick(x.type)}
              className="text-left rounded-lg border border-outline-variant p-3 hover:border-secondary hover:bg-surface-container-lowest transition-colors"
            >
              <p className="text-[10px] uppercase font-bold tracking-wider text-outline">{x.label}</p>
              <p className={`text-body-lg font-bold tabular-nums ${x.cls}`}>{formatMoney(x.value)}</p>
              <p className="text-[11px] text-on-surface-variant">{x.sub}</p>
            </button>
          ))}
        </div>
        <div>
          <div className="flex justify-between text-[12px] mb-1.5">
            <span className="font-bold text-primary">Of the cashback earned this period</span>
            <span className="text-on-surface-variant">
              Redemption rate <b className="tabular-nums text-primary">{redemption === null ? "—" : `${redemption.toFixed(1)}%`}</b>
            </span>
          </div>
          <StackBar
            format={formatMoney}
            parts={[
              { key: "spent", label: "Spent", value: Math.min(spent, earned), color: "#1e3a8a", onClick: () => onPick("spend") },
              { key: "reversed", label: "Reversed", value: n(t.reversed), color: "#c62828", onClick: () => onPick("earn_reversal") },
              { key: "held", label: "Not used yet", value: Math.max(0, earned - spent - n(t.reversed)), color: "#c08a00" },
            ]}
          />
          <p className="mt-2 text-[11px] text-outline">
            Spending in the period can include cashback earned earlier, so it&apos;s capped at what was earned here. The bar is a guide, not a ledger.
          </p>
        </div>
      </div>
    </Panel>
  );
}

function RatesPanel({ data }: { data: CashbackSummary }) {
  const rates = Object.entries(data.rates);
  return (
    <Panel title="Current rates">
      {rates.length === 0 ? (
        <p className="p-6 text-center text-body-sm text-on-surface-variant">No cashback rates configured.</p>
      ) : (
        <ul className="divide-y divide-outline-variant">
          {rates.map(([type, pct]) => {
            const awarding = data.awarding.includes(type);
            return (
              <li key={type} className="px-4 py-3 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-body-sm font-bold text-primary">{txnTypeLabel(type)}</p>
                  <p className="text-[11px] text-outline">{awarding ? "Awards cashback today" : n(pct) > 0 ? "Rate set, but nothing awards it yet" : "Off"}</p>
                </div>
                <span className="text-body-lg font-bold tabular-nums text-primary">{n(pct)}%</span>
                <Tag tone={awarding ? "green" : "grey"}>{awarding ? "Live" : "Not live"}</Tag>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

type TypeRow = CashbackTotals & { transaction_type: string };

function typeColumns(rows: TypeRow[]): Column<TypeRow>[] {
  const earnedTotal = rows.reduce((s, r) => s + n(r.earned), 0);
  const money = (k: keyof CashbackTotals, header: string): Column<TypeRow> => ({
    key: k,
    header,
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (r) => formatMoney(r[k]),
    sortValue: (r) => n(r[k]),
  });
  return [
    { key: "transaction_type", header: "Transaction type", className: "font-bold text-primary", render: (r) => txnTypeLabel(r.transaction_type) },
    {
      key: "earned",
      header: "Earned",
      align: "right",
      render: (r) => <ShareBar value={n(r.earned)} total={earnedTotal} color="#2e7d32">{formatMoney(r.earned)}</ShareBar>,
      sortValue: (r) => n(r.earned),
    },
    money("spent", "Spent"),
    money("refunded", "Refunded"),
    money("reversed", "Reversed"),
    money("unrecovered", "Unrecovered"),
    money("net_awarded", "Net awarded"),
    { key: "customers", header: "Customers", align: "right", className: "tabular-nums", render: (r) => formatCount(r.customers), sortValue: (r) => n(r.customers) },
  ];
}
