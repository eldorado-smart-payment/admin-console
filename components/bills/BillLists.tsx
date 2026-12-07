"use client";

/** The Bill dashboard's list tabs: billers, transactions and exceptions, all scoped to the dashboard's focus. */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RatePill, ShareBar } from "@/components/finance/charts";
import { ExceptionModal } from "@/components/finance/ExceptionModal";
import { BillRefCell, billHref } from "@/components/finance/billAudit";
import { Segments } from "@/components/hubs/parts";
import {
  DataTable, ExportButtons, FilterBar, Pager, Panel, SearchField, SelectField, Tag, TextField, type Column,
} from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney, labelize, toNumber } from "@/lib/format";
import {
  BILL_AUDIT_BILLERS_PATH, BILL_AUDIT_TXN_PATH, SETTLEMENT_STATUSES, exportFile, getBillAuditBillers, listBillAuditExceptions,
  listBillAuditTransactions, resolveBillAuditException, type BillAuditEntry, type BillAuditFilters, type BillAuditRow,
  type ReconException,
} from "@/lib/staffApi";
import { useApi, useDebounced, useFilters } from "@/lib/useApi";

export const PROVIDER_LABEL: Record<string, string> = { "9psb": "9PSB", flutterwave: "Flutterwave" };
const n = (v: unknown) => toNumber(v) ?? 0;

// ─── Billers ────────────────────────────────────────────────────────────────

export function BillersTab({ focus, onPick }: { focus: BillAuditFilters; onPick: (row: BillAuditRow) => void }) {
  const { data, loading, error } = useApi(() => getBillAuditBillers(focus), `bills:billers:${JSON.stringify(focus)}`);
  const rows = data?.billers ?? [];
  const totalPaid = rows.reduce((s, r) => s + Math.max(0, n(r.customer_paid ?? r.total_spent)), 0);
  const totalNet = rows.reduce((s, r) => s + Math.max(0, n(r.net_profit)), 0);
  const columns: Column<BillAuditRow>[] = [
    {
      key: "biller",
      header: "Biller",
      sortValue: (r) => r.biller ?? "",
      render: (r) => (
        <div className="min-w-40">
          <p className="font-bold text-primary">{r.biller || "Unknown biller"}</p>
          <p className="text-[11px] text-outline">{r.category ? labelize(r.category.toLowerCase()) : "Uncategorised"}</p>
        </div>
      ),
    },
    { key: "count", header: "Bills", align: "right", className: "tabular-nums", sortValue: (r) => r.count, render: (r) => formatCount(r.count) },
    {
      key: "customer_paid",
      header: "Customer paid",
      align: "right",
      sortValue: (r) => n(r.customer_paid ?? r.total_spent),
      render: (r) => <ShareBar value={n(r.customer_paid ?? r.total_spent)} total={totalPaid}>{formatMoney(r.customer_paid ?? r.total_spent)}</ShareBar>,
    },
    { key: "revenue", header: "Revenue", align: "right", className: "tabular-nums whitespace-nowrap", sortValue: (r) => n(r.revenue), render: (r) => formatMoney(r.revenue) },
    {
      key: "net_profit",
      header: "Net profit",
      align: "right",
      sortValue: (r) => n(r.net_profit),
      render: (r) => (
        <ShareBar value={n(r.net_profit)} total={totalNet} color="#2e7d32">
          <span className={n(r.net_profit) < 0 ? "text-error font-bold" : "font-bold"}>{formatMoney(r.net_profit)}</span>
        </ShareBar>
      ),
    },
    { key: "net_margin_rate", header: "Margin", align: "right", sortValue: (r) => r.net_margin_rate, render: (r) => <RatePill value={r.net_margin_rate} good={1} bad={0} /> },
    { key: "failure_rate", header: "Failures", align: "right", sortValue: (r) => r.failure_rate, render: (r) => <RatePill value={r.failure_rate} good={2} bad={5} higherIsBetter={false} /> },
    {
      key: "unsettled",
      header: "Unsettled",
      align: "right",
      sortValue: (r) => r.unsettled_count,
      render: (r) => <span className={`tabular-nums ${r.unsettled_count ? "text-[#B26A00] font-bold" : "text-outline"}`}>{formatCount(r.unsettled_count)}</span>,
    },
  ];
  return (
    <Panel
      title={data ? `Billers (${formatCount(data.count)})` : "Billers"}
      actions={
        <>
          <span className="text-[11px] text-outline">Click a header to sort · click a biller to focus on it</span>
          <ExportButtons onExport={(fmt) => exportFile(BILL_AUDIT_BILLERS_PATH, focus, fmt, "bill-billers")} />
        </>
      }
    >
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r, i) => `${r.category}:${r.biller}:${i}`}
        loading={loading}
        error={error}
        empty="No bill payments match this focus."
        onRowClick={onPick}
      />
    </Panel>
  );
}

// ─── Transactions ───────────────────────────────────────────────────────────

export type TxnPreset = { status?: string; settlement_status?: string };

const txnColumns: Column<BillAuditEntry>[] = [
  { key: "occurred_at", header: "When", className: "whitespace-nowrap text-[12px]", render: (e) => formatDateTime(e.occurred_at) },
  { key: "ref", header: "Reference", render: (e) => <BillRefCell entry={e} /> },
  {
    key: "biller",
    header: "Biller",
    render: (e) => (
      <div className="min-w-36">
        <p className="font-bold">{e.biller || e.biller_code || "—"}</p>
        <p className="text-[11px] text-outline">
          {PROVIDER_LABEL[e.provider] ?? e.provider} · {e.biller_type ? labelize(e.biller_type.toLowerCase()) : "Uncategorised"}
        </p>
      </div>
    ),
  },
  {
    key: "customer",
    header: "Customer",
    render: (e) => (
      <div className="text-[12px] min-w-32">
        <p className="truncate max-w-48">{e.user_email ?? "—"}</p>
        <p className="font-mono text-outline">{e.customer_account || ""}</p>
      </div>
    ),
  },
  { key: "customer_paid", header: "Paid", align: "right", className: "tabular-nums whitespace-nowrap font-bold", render: (e) => formatMoney(e.customer_paid ?? e.gross_amount) },
  {
    key: "earn",
    header: "We earned",
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (e) => (
      <div>
        <p className={n(e.net_profit) < 0 ? "text-error font-bold" : "font-bold text-[#2E7D32]"}>{formatMoney(e.net_profit)}</p>
        <p className="text-[10px] text-outline">fee {formatMoney(e.customer_fee)} · comm. {formatMoney(e.provider_commission)}</p>
      </div>
    ),
  },
  { key: "status", header: "Status", render: (e) => <Tag value={e.status} /> },
  { key: "settlement_status", header: "Settlement", render: (e) => <Tag value={e.settlement_status} /> },
];

const STATUS_CHIPS = [
  { value: "", label: "All" },
  { value: "completed", label: "Completed" },
  { value: "pending", label: "Pending" },
  { value: "failed", label: "Failed" },
  { value: "reversed", label: "Reversed" },
];

export function TransactionsTab({ focus, preset }: { focus: BillAuditFilters; preset: TxnPreset }) {
  const router = useRouter();
  const { filters, set, reset, page, setPage } = useFilters({
    status: preset.status ?? "",
    settlement_status: preset.settlement_status ?? "",
    reference: "",
    min_amount: "",
    max_amount: "",
  });
  const reference = useDebounced(filters.reference);
  const base = { ...focus, ...filters, reference };
  const query = { ...base, page, page_size: 25 };
  const { data, loading, error } = useApi(() => listBillAuditTransactions(query), `bills:txns:${JSON.stringify(query)}`);

  return (
    <>
      <FilterBar onReset={reset}>
        <div className="flex gap-1 flex-wrap" role="group" aria-label="Status">
          {STATUS_CHIPS.map((c) => (
            <button
              key={c.value || "all"}
              type="button"
              aria-pressed={filters.status === c.value}
              onClick={() => set("status", c.value)}
              className={`px-2.5 py-1 rounded-full text-[12px] font-bold border transition-colors ${
                filters.status === c.value ? "bg-primary text-on-primary border-primary" : "border-outline-variant text-on-surface-variant hover:border-primary"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <SearchField label="Reference" value={filters.reference} onChange={(v) => set("reference", v)} placeholder="Ours or the provider's" />
        <SelectField label="Settlement" value={filters.settlement_status} onChange={(v) => set("settlement_status", v)} options={SETTLEMENT_STATUSES} className="w-36" />
        <TextField label="Min ₦" value={filters.min_amount} onChange={(v) => set("min_amount", v.replace(/[^\d.]/g, ""))} className="w-24" />
        <TextField label="Max ₦" value={filters.max_amount} onChange={(v) => set("max_amount", v.replace(/[^\d.]/g, ""))} className="w-24" />
        <div className="ml-auto">
          <ExportButtons onExport={(fmt) => exportFile(BILL_AUDIT_TXN_PATH, base, fmt, "bill-payments")} />
        </div>
      </FilterBar>
      <Panel
        title={data ? `${formatCount(data.count)} bill payment${data.count === 1 ? "" : "s"}` : "Bill payments"}
        actions={<span className="text-[11px] text-outline">Click a payment for its settlement lines and exceptions</span>}
      >
        <DataTable
          columns={txnColumns}
          rows={data?.data ?? []}
          rowKey={(e) => e.id}
          loading={loading}
          error={error}
          empty="No bill payments match."
          onRowClick={(e) => router.push(billHref(e.id))}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}

// ─── Exceptions ─────────────────────────────────────────────────────────────

export function ExceptionsTab({ provider, onChanged }: { provider: string; onChanged?: () => void }) {
  const [status, setStatus] = useState<"open" | "resolved" | "ignored">("open");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<ReconException | null>(null);
  const [now] = useState(() => Date.now());
  const query = { status, provider: provider || undefined, page, page_size: 25 };
  const { data, loading, error, reload } = useApi(() => listBillAuditExceptions(query), `bills:exc:${JSON.stringify(query)}`);

  const columns: Column<ReconException>[] = [
    {
      key: "age",
      header: "Age",
      render: (x) => {
        const days = Math.max(0, Math.floor((now - new Date(x.created_at).getTime()) / 86_400_000));
        const cls = x.status !== "open" ? "text-outline" : days >= 7 ? "bg-[#FFEBEE] text-[#C62828]" : days >= 3 ? "bg-[#FFF3E0] text-[#B26A00]" : "bg-surface-container text-on-surface-variant";
        return <span className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${cls}`}>{days === 0 ? "today" : `${days}d`}</span>;
      },
    },
    { key: "type", header: "Problem", render: (x) => <Tag value={x.type} /> },
    { key: "provider", header: "Provider", render: (x) => PROVIDER_LABEL[x.provider] ?? x.provider },
    { key: "reference", header: "Reference", render: (x) => <span className="font-mono text-[12px]">{x.entry_reference || x.reference || "—"}</span> },
    { key: "expected", header: "Expected", align: "right", className: "tabular-nums", render: (x) => formatMoney(x.expected) },
    { key: "actual", header: "Actual", align: "right", className: "tabular-nums", render: (x) => formatMoney(x.actual) },
    {
      key: "variance",
      header: "Variance",
      align: "right",
      className: "tabular-nums font-bold",
      render: (x) => <span className={n(x.variance) < 0 ? "text-error" : n(x.variance) > 0 ? "text-[#B26A00]" : ""}>{formatMoney(x.variance)}</span>,
    },
    { key: "created_at", header: "Raised", className: "whitespace-nowrap text-[12px]", render: (x) => formatDateTime(x.created_at) },
  ];

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Segments
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            { value: "open", label: "Open" },
            { value: "resolved", label: "Resolved" },
            { value: "ignored", label: "Ignored" },
          ]}
        />
        {data && <span className="text-[12px] text-on-surface-variant">{formatCount(data.count)} {status}</span>}
      </div>
      <Panel>
        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(x) => x.id}
          loading={loading}
          error={error}
          empty={status === "open" ? "No open exceptions. Everything reconciles." : `No ${status} exceptions.`}
          onRowClick={setOpen}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
      {open && (
        <ExceptionModal
          id={open.id}
          initial={open}
          resolve={resolveBillAuditException}
          entryHref={billHref}
          onClose={() => setOpen(null)}
          onResolved={() => {
            reload();
            onChanged?.();
          }}
        />
      )}
    </>
  );
}
