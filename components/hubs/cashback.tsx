"use client";

/** Cashback Hub lists (contract §20): ledger entries and customers, plus the labels both use. */
import Link from "next/link";
import { useState } from "react";
import { ShareBar } from "@/components/finance/charts";
import type { Check } from "@/components/finance/overview";
import { Chips } from "@/components/hubs/parts";
import { Icon } from "@/components/ui/Icon";
import {
  DataTable, DetailGrid, ExportButtons, FilterBar, Modal, Pager, Panel, SearchField, SelectField, Tag, type Column,
} from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney, labelize, toNumber } from "@/lib/format";
import type { Range } from "@/lib/period";
import {
  CASHBACK_CUSTOMERS_PATH, CASHBACK_ENTRIES_PATH, exportFile, listCashbackCustomers, listCashbackEntries,
  type CashbackCustomer, type CashbackEntry, type CashbackSummary,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

export const ENTRY_LABEL: Record<string, string> = {
  earn: "Earned",
  spend: "Spent",
  refund: "Refunded",
  earn_reversal: "Reversed",
};

export const TXN_TYPE_LABEL: Record<string, string> = {
  bill_payment: "Bill payment",
  card_funding: "Card funding",
  inter_bank_transfer: "Interbank transfer",
};
export const txnTypeLabel = (t: string) => TXN_TYPE_LABEL[t] ?? labelize(t);

/** Earn and refund add to the customer's cashback balance; spend and reversal take from it. */
const CREDIT = new Set(["earn", "refund"]);

function SignedAmount({ entry }: { entry: CashbackEntry }) {
  const credit = CREDIT.has(entry.entry_type);
  return (
    <span className={`tabular-nums font-bold whitespace-nowrap ${credit ? "text-[#2E7D32]" : "text-[#C62828]"}`}>
      {credit ? "+" : "−"}
      {formatMoney(Math.abs(toNumber(entry.amount) ?? 0))}
    </span>
  );
}

function SourceCell({ entry }: { entry: CashbackEntry }) {
  const s = entry.source;
  return (
    <div className="min-w-0">
      <p className="font-mono text-[12px] truncate" title={entry.source_transaction_id}>{entry.source_transaction_id || "—"}</p>
      <p className="text-[11px] text-outline truncate">
        {txnTypeLabel(entry.transaction_type)}
        {s?.biller ? ` · ${s.biller}` : ""}
        {s?.bill_type ? ` ${labelize(s.bill_type)}` : ""}
        {!s && " · transaction not found"}
      </p>
    </div>
  );
}

const entryColumns: Column<CashbackEntry>[] = [
  { key: "created_at", header: "When", className: "whitespace-nowrap", render: (e) => formatDateTime(e.created_at), sortValue: (e) => e.created_at },
  {
    key: "user",
    header: "Customer",
    render: (e) => (e.user ? <div className="min-w-0"><p className="font-bold text-primary truncate">{e.user.name || e.user.email}</p><p className="text-[11px] text-outline truncate">{e.user.email}</p></div> : "—"),
  },
  { key: "entry_type", header: "Movement", render: (e) => <Tag value={e.entry_type}>{ENTRY_LABEL[e.entry_type] ?? e.entry_type}</Tag> },
  { key: "source", header: "Transaction", render: (e) => <SourceCell entry={e} /> },
  {
    key: "calculation_base",
    header: "Base × rate",
    align: "right",
    className: "tabular-nums whitespace-nowrap text-on-surface-variant",
    render: (e) => (e.entry_type === "earn" && e.calculation_base !== null ? `${formatMoney(e.calculation_base)} × ${toNumber(e.percentage) ?? 0}%` : "—"),
  },
  { key: "amount", header: "Amount", align: "right", render: (e) => <SignedAmount entry={e} />, sortValue: (e) => toNumber(e.amount) },
  { key: "balance_after", header: "Balance after", align: "right", className: "tabular-nums whitespace-nowrap", render: (e) => formatMoney(e.balance_after), sortValue: (e) => toNumber(e.balance_after) },
  {
    key: "unrecovered_amount",
    header: "Unrecovered",
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (e) => ((toNumber(e.unrecovered_amount) ?? 0) > 0 ? <b className="text-[#B26A00]">{formatMoney(e.unrecovered_amount)}</b> : <span className="text-outline">—</span>),
  },
];

export type CustomerFocus = { id: number; label: string };

/** The ledger: every movement of cashback, newest first. */
export function EntriesList({ range, entryType, onEntryType, customer, onClearCustomer, transactionTypes }: {
  range: Range;
  entryType: string;
  onEntryType: (v: string) => void;
  customer: CustomerFocus | null;
  onClearCustomer: () => void;
  transactionTypes: string[];
}) {
  const { filters, set, reset, page, setPage } = useFilters({ transaction_type: "", user_email: "", reference: "" });
  const base = { ...range, ...filters, entry_type: entryType, user: customer?.id };
  const query = { ...base, page, page_size: 25 };
  const { data, loading, error } = useApi(() => listCashbackEntries(query), `cb-entries:${JSON.stringify(query)}`);
  const [open, setOpen] = useState<CashbackEntry | null>(null);

  return (
    <>
      <FilterBar
        onReset={() => {
          reset();
          onEntryType("");
          onClearCustomer();
        }}
      >
        <Chips
          label="Movement"
          value={entryType}
          onChange={(v) => {
            onEntryType(v);
            setPage(1);
          }}
          options={[{ value: "", label: "All" }, ...Object.entries(ENTRY_LABEL).map(([value, label]) => ({ value, label }))]}
        />
        <SelectField
          label="Transaction type"
          value={filters.transaction_type}
          onChange={(v) => set("transaction_type", v)}
          options={transactionTypes.map((t) => ({ value: t, label: txnTypeLabel(t) }))}
          className="w-44"
        />
        {!customer && <SearchField label="Customer email" value={filters.user_email} onChange={(v) => set("user_email", v)} placeholder="Contains…" className="w-56" />}
        <SearchField label="Transaction ID" value={filters.reference} onChange={(v) => set("reference", v.trim())} placeholder="Exact ID" className="w-52" />
        <div className="ml-auto">
          <ExportButtons onExport={(fmt) => exportFile(CASHBACK_ENTRIES_PATH, base, fmt, "cashback-entries")} />
        </div>
      </FilterBar>
      {customer && (
        <div className="flex items-center gap-2 text-body-sm">
          <span className="text-on-surface-variant">Showing one customer:</span>
          <button type="button" onClick={onClearCustomer} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary text-on-primary text-[12px] font-bold">
            {customer.label} <Icon name="close" className="text-[14px]" />
          </button>
        </div>
      )}
      <Panel
        title={data ? `${formatCount(data.count)} cashback movement${data.count === 1 ? "" : "s"}` : "Cashback movements"}
        actions={<span className="text-[11px] text-outline">Click a row for the transaction behind it</span>}
      >
        <DataTable columns={entryColumns} rows={data?.data ?? []} rowKey={(e) => e.id} loading={loading} error={error} empty="No cashback movements match." onRowClick={setOpen} />
        <Pager meta={data} onPage={setPage} />
      </Panel>
      {open && <EntryModal entry={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function EntryModal({ entry, onClose }: { entry: CashbackEntry; onClose: () => void }) {
  const s = entry.source;
  const unrecovered = toNumber(entry.unrecovered_amount) ?? 0;
  return (
    <Modal title={<span className="flex items-center gap-2">Cashback {ENTRY_LABEL[entry.entry_type]?.toLowerCase() ?? entry.entry_type} <Tag value={entry.entry_type}>{ENTRY_LABEL[entry.entry_type]}</Tag></span>} onClose={onClose} wide>
      <DetailGrid
        items={[
          { label: "Amount", value: <SignedAmount entry={entry} /> },
          { label: "Balance", value: <span className="tabular-nums">{formatMoney(entry.balance_before)} → <b>{formatMoney(entry.balance_after)}</b></span> },
          { label: "When", value: formatDateTime(entry.created_at) },
          {
            label: "Customer",
            value: entry.user ? <Link className="text-secondary font-bold hover:underline" href={`/users/${entry.user.id}`}>{entry.user.name || entry.user.email}</Link> : "—",
          },
          ...(entry.entry_type === "earn"
            ? [{ label: "Calculation", value: `${toNumber(entry.percentage) ?? 0}% of ${formatMoney(entry.calculation_base)} paid from the main wallet` }]
            : []),
          ...(entry.entry_type === "earn_reversal"
            ? [{ label: "Unrecovered", value: unrecovered > 0 ? <b className="text-[#B26A00]">{formatMoney(unrecovered)} already spent, couldn&apos;t be taken back</b> : "Fully taken back" }]
            : []),
        ]}
      />
      <h4 className="px-4 pt-2 text-label-md font-bold text-primary uppercase tracking-wider">Transaction</h4>
      {s ? (
        <DetailGrid
          items={[
            { label: "Transaction ID", value: <span className="font-mono">{entry.source_transaction_id}</span> },
            { label: "Type", value: txnTypeLabel(s.type || entry.transaction_type) },
            { label: "Status", value: <Tag value={s.status} /> },
            { label: "Amount", value: formatMoney(s.amount) },
            ...(s.biller ? [{ label: "Biller", value: `${s.biller}${s.bill_type ? ` · ${labelize(s.bill_type)}` : ""}` }] : []),
            ...(s.account_number ? [{ label: "Account / phone", value: <span className="font-mono">{s.account_number}</span> }] : []),
            { label: "Made", value: formatDateTime(s.created_at) },
          ]}
        />
      ) : (
        <p className="p-4 text-body-sm text-on-surface-variant">
          Transaction <span className="font-mono">{entry.source_transaction_id || "—"}</span> can&apos;t be found.
        </p>
      )}
    </Modal>
  );
}

const customerColumns = (rows: CashbackCustomer[]): Column<CashbackCustomer>[] => {
  const total = (k: keyof CashbackCustomer) => rows.reduce((s, r) => s + (toNumber(r[k]) ?? 0), 0);
  const balanceTotal = total("balance");
  const earnedTotal = total("earned");
  const money = (k: keyof CashbackCustomer, header: string): Column<CashbackCustomer> => ({
    key: k,
    header,
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (r) => formatMoney(r[k]),
    sortValue: (r) => toNumber(r[k]),
  });
  return [
    {
      key: "user_email",
      header: "Customer",
      render: (r) => <div className="min-w-0"><p className="font-bold text-primary truncate">{r.user_name || r.user_email}</p><p className="text-[11px] text-outline truncate">{r.user_email}</p></div>,
      sortValue: (r) => r.user_email,
    },
    { key: "balance", header: "Balance now", align: "right", render: (r) => <ShareBar value={toNumber(r.balance) ?? 0} total={balanceTotal}><b>{formatMoney(r.balance)}</b></ShareBar>, sortValue: (r) => toNumber(r.balance) },
    {
      key: "earned",
      header: "Earned",
      align: "right",
      render: (r) => <ShareBar value={toNumber(r.earned) ?? 0} total={earnedTotal} color="#2e7d32">{formatMoney(r.earned)} <span className="text-outline text-[11px]">×{formatCount(r.earned_count)}</span></ShareBar>,
      sortValue: (r) => toNumber(r.earned),
    },
    money("spent", "Spent"),
    money("refunded", "Refunded"),
    money("reversed", "Reversed"),
    {
      key: "unrecovered",
      header: "Unrecovered",
      align: "right",
      className: "tabular-nums whitespace-nowrap",
      render: (r) => ((toNumber(r.unrecovered) ?? 0) > 0 ? <b className="text-[#B26A00]">{formatMoney(r.unrecovered)}</b> : <span className="text-outline">—</span>),
      sortValue: (r) => toNumber(r.unrecovered),
    },
  ];
};

/** One row per customer with a cashback wallet; click one to see their movements. */
export function CustomersList({ range, onPick }: { range: Range; onPick: (c: CustomerFocus) => void }) {
  const { filters, set, reset, page, setPage } = useFilters({ user_email: "", has_balance: "", active: "" });
  const base = { ...range, ...filters };
  const query = { ...base, page, page_size: 25 };
  const { data, loading, error } = useApi(() => listCashbackCustomers(query), `cb-customers:${JSON.stringify(query)}`);
  const rows = data?.data ?? [];
  const show = filters.has_balance ? "balance" : filters.active ? "active" : "";
  return (
    <>
      <FilterBar onReset={reset}>
        <Chips
          label="Show"
          value={show}
          onChange={(v) => {
            set("has_balance", v === "balance" ? "true" : "");
            set("active", v === "active" ? "true" : "");
          }}
          options={[
            { value: "", label: "All with a wallet" },
            { value: "balance", label: "Holding cashback now" },
            { value: "active", label: "Earned this period" },
          ]}
        />
        <SearchField label="Customer email" value={filters.user_email} onChange={(v) => set("user_email", v)} placeholder="Contains…" className="w-56" />
        <div className="ml-auto">
          <ExportButtons onExport={(fmt) => exportFile(CASHBACK_CUSTOMERS_PATH, base, fmt, "cashback-customers")} />
        </div>
      </FilterBar>
      <Panel
        title={data ? `${formatCount(data.count)} customer${data.count === 1 ? "" : "s"}` : "Customers"}
        actions={<span className="text-[11px] text-outline">Biggest earners first · click a customer for their history</span>}
      >
        <DataTable
          columns={customerColumns(rows)}
          rows={rows}
          rowKey={(r) => r.user_id}
          loading={loading}
          error={error}
          empty="No customers match."
          onRowClick={(r) => onPick({ id: r.user_id, label: r.user_name || r.user_email })}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}

/** What an auditor should look at first, each opening the ledger filtered to it. */
export function cashbackChecks(data: CashbackSummary, show: (type: string) => void): Check[] {
  const t = data.totals;
  const num = (v: unknown) => toNumber(v) ?? 0;
  const checks: Check[] = [];

  const unrecovered = num(t.unrecovered);
  checks.push(
    unrecovered > 0
      ? { key: "unrecovered", status: "warn", title: `${formatMoney(unrecovered)} couldn't be taken back`, detail: "Cashback on reversed transactions that customers had already spent. Eldorado absorbs it.", onClick: () => show("earn_reversal"), action: "Reversals" }
      : { key: "unrecovered", status: "ok", title: "All reversed cashback recovered", detail: "Nothing awarded on a reversed transaction was lost." },
  );

  const idle = Object.entries(data.rates).filter(([type, pct]) => num(pct) > 0 && !data.awarding.includes(type));
  checks.push(
    idle.length > 0
      ? { key: "idle_rates", status: "warn", title: `${idle.length} rate${idle.length === 1 ? "" : "s"} set but not live`, detail: `${idle.map(([type, pct]) => `${txnTypeLabel(type)} ${num(pct)}%`).join(", ")}. Customers may expect cashback that never arrives.` }
      : { key: "idle_rates", status: "ok", title: "Rates match what awards cashback", detail: "Every rate set above 0% is live." },
  );

  const reversed = num(t.reversed);
  if (reversed > 0) checks.push({ key: "reversed", status: "info", title: `${formatMoney(reversed)} reversed`, detail: "Taken back because the transaction behind it was reversed.", onClick: () => show("earn_reversal"), action: "Reversals" });

  const refunded = num(t.refunded);
  if (refunded > 0) checks.push({ key: "refunded", status: "info", title: `${formatMoney(refunded)} refunded`, detail: "Spent cashback given back because the payment failed.", onClick: () => show("refund"), action: "Refunds" });

  checks.push({ key: "owed", status: "info", title: `${formatMoney(data.outstanding_balance)} owed in cashback`, detail: `What ${formatCount(data.customers_with_balance)} customers hold now and can spend. A liability, whatever the dates.` });

  if (num(t.earned) === 0 && data.awarding.length > 0) checks.push({ key: "none", status: "info", title: "No cashback earned in this period", detail: "Check the period, or whether the live transaction types had any completed payments." });

  return checks;
}
