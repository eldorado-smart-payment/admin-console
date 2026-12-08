"use client";

import { useRouter } from "next/navigation";
import { BillFilterFields, BillRefCell, billHref } from "@/components/finance/billAudit";
import {
  DataTable, ExportButtons, FilterBar, PageHeader, Pager, Panel, SearchField, SelectField, Tag, TextField,
  monthToDate, type Column,
} from "@/components/ui/kit";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  BILL_AUDIT_TXN_PATH, ENTRY_STATUSES, SETTLEMENT_STATUSES, exportFile, listBillAuditTransactions, type BillAuditEntry,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const money = (key: keyof BillAuditEntry, header: string, bold = false): Column<BillAuditEntry> => ({
  key,
  header,
  align: "right",
  className: `tabular-nums whitespace-nowrap ${bold ? "font-bold" : ""}`,
  render: (e) => formatMoney(e[key]),
});

const columns: Column<BillAuditEntry>[] = [
  { key: "occurred_at", header: "Occurred", className: "whitespace-nowrap", render: (e) => formatDateTime(e.occurred_at) },
  { key: "ref", header: "Reference", render: (e) => <BillRefCell entry={e} /> },
  {
    key: "biller",
    header: "Provider / biller",
    render: (e) => (
      <div className="min-w-36">
        <p className="font-bold">{e.provider} · <span className="font-normal">{e.biller_type}</span></p>
        <p className="text-[12px] text-outline">{e.biller || e.biller_code || "—"}</p>
      </div>
    ),
  },
  {
    key: "customer",
    header: "Paid for",
    render: (e) => (
      <div>
        <p className="font-mono text-[12px]">{e.customer_account || "—"}</p>
        <p className="text-[11px] text-outline">{e.user_email ?? ""}</p>
      </div>
    ),
  },
  money("gross_amount", "Amount"),
  money("provider_commission", "Commission"),
  money("cashback_cost", "Cashback cost"),
  money("net_profit", "Net profit", true),
  { key: "status", header: "Status", render: (e) => <Tag value={e.status} /> },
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
];

export default function BillAuditTransactionsPage() {
  const router = useRouter();
  const { filters, set, reset, page, setPage } = useFilters({
    ...monthToDate(),
    provider: "",
    biller_type: "",
    biller: "",
    status: "",
    settlement_status: "",
    reference: "",
    min_amount: "",
    max_amount: "",
  });
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error } = useApi(() => listBillAuditTransactions(query), `bill-audit-txns:${JSON.stringify(query)}`);

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Bill audit", "Bill payments"]}
        title="Bill payments"
        description="Each bill payment with its economics and settlement."
        actions={<ExportButtons onExport={(fmt) => exportFile(BILL_AUDIT_TXN_PATH, filters, fmt, "bill-audit-transactions")} />}
      />
      <FilterBar onReset={reset}>
        <BillFilterFields filters={filters} set={set} />
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={ENTRY_STATUSES} className="w-36" />
        <SelectField label="Settlement" value={filters.settlement_status} onChange={(v) => set("settlement_status", v)} options={SETTLEMENT_STATUSES} className="w-40" />
        <SearchField label="Reference" value={filters.reference} onChange={(v) => set("reference", v)} placeholder="Ours or the provider's" />
        <TextField label="Min amount" type="number" value={filters.min_amount} onChange={(v) => set("min_amount", v)} className="w-32" />
        <TextField label="Max amount" type="number" value={filters.max_amount} onChange={(v) => set("max_amount", v)} className="w-32" />
      </FilterBar>
      <Panel>
        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(e) => e.id}
          loading={loading}
          error={error}
          empty="No bill payments match these filters."
          onRowClick={(e) => router.push(billHref(e.id))}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}
