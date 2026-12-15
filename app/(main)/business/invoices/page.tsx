"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import {
  ACTION_TEXT, ActionButtons, AreaSwitch, InvoiceStateTag, NoAccess, OwnerCell, ReasonModal, SelectionBar, actionEffect, bulkSummary, forbidden,
  selectColumn, useSelection,
} from "@/components/business/parts";
import { Chips } from "@/components/hubs/parts";
import {
  Alert, DataTable, FilterBar, Loading, NoticeBar, PageHeader, Pager, Panel, SearchField, SelectField, TextField, type Column, type Notice,
} from "@/components/ui/kit";
import { formatCount, formatCurrency, formatDateTime, labelize } from "@/lib/format";
import { DELETED_OPTIONS, INVOICE_TYPES, invoiceBlock, invoiceStateQuery, invoices, recordActions, type Invoice, type RecordAction } from "@/lib/businessApi";
import { useApi, useFilters } from "@/lib/useApi";

const STATES = [
  { value: "", label: "All" },
  { value: "unpaid", label: "Unpaid" },
  { value: "overdue", label: "Overdue" },
  { value: "paid", label: "Paid" },
  { value: "rejected", label: "Rejected" },
  { value: "inactive", label: "Switched off" },
];
export default function InvoicesPage() {
  return (
    <Suspense fallback={<Loading label="Loading invoices..." />}>
      <Invoices />
    </Suspense>
  );
}

function Invoices() {
  const params = useSearchParams();
  const router = useRouter();
  const p = (k: string) => params?.get(k) ?? "";
  const { filters, set, reset, page, setPage } = useFilters({
    search: "", state: p("state"), invoice_type: "", deleted: p("deleted"), user: p("user"), start_date: "", end_date: "",
  });
  const { state, ...rest } = filters;
  const query = { ...rest, ...invoiceStateQuery(state), page };
  const list = useApi(() => invoices.list(query), `biz-invoices:${JSON.stringify(query)}`);
  const sel = useSelection();
  const [acting, setActing] = useState<{ invoice: Invoice; action: RecordAction } | null>(null);
  const [bulk, setBulk] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const rows = list.data?.data ?? [];

  const columns: Column<Invoice>[] = [
    selectColumn(sel, rows),
    {
      key: "invoice",
      header: "Invoice",
      render: (i) => (
        <div className="min-w-0 max-w-[16rem]">
          <p className="font-bold truncate" title={i.description ?? ""}>{i.description || "No description"}</p>
          <p className="font-mono text-[11px] text-on-surface-variant truncate">{i.invoice_id}</p>
        </div>
      ),
    },
    { key: "owner", header: "From", render: (i) => <OwnerCell owner={i.owner} /> },
    {
      key: "to",
      header: "To",
      render: (i) => (
        <div className="min-w-0 max-w-[14rem]">
          <p className="truncate">{i.receiver_name || "—"}</p>
          <p className="text-[11px] text-on-surface-variant truncate">{i.email}</p>
        </div>
      ),
    },
    { key: "amount", header: "Amount", align: "right", sortValue: (i) => Number(i.amount), render: (i) => formatCurrency(i.amount, i.currency) },
    {
      key: "due",
      header: "Due",
      sortValue: (i) => i.due_date,
      render: (i) => <span className={`whitespace-nowrap ${i.is_overdue ? "text-error font-bold" : ""}`}>{i.due_date ?? "—"}</span>,
    },
    { key: "state", header: "State", render: (i) => <InvoiceStateTag invoice={i} /> },
    { key: "created_at", header: "Created", sortValue: (i) => i.created_at, render: (i) => <span className="whitespace-nowrap">{formatDateTime(i.created_at)}</span> },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (i) => <ActionButtons compact actions={recordActions(i, invoiceBlock(i))} onPick={(action) => setActing({ invoice: i, action })} />,
    },
  ];

  return (
    <>
      <PageHeader
        crumbs={["Payment links & invoices", "Invoices"]}
        title="Invoices"
        description="Every invoice customers have sent. Switching one off or deleting it stops its pay page; a deleted invoice can be restored."
        actions={<AreaSwitch base="/business/invoices" current="list" />}
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Owner, invoice id, receiver, payer email or description" />
        <Chips label="State" value={filters.state} onChange={(v) => set("state", v)} options={STATES} />
        <SelectField label="Type" value={filters.invoice_type} onChange={(v) => set("invoice_type", v)} options={INVOICE_TYPES.map((t) => ({ value: t, label: labelize(t.toLowerCase()) }))} className="w-32" />
        <SelectField label="Deleted" value={filters.deleted} onChange={(v) => set("deleted", v)} options={DELETED_OPTIONS} placeholder="Hide deleted" className="w-40" />
        <TextField label="Created from" type="date" value={filters.start_date} onChange={(v) => set("start_date", v)} className="w-40" />
        <TextField label="To" type="date" value={filters.end_date} onChange={(v) => set("end_date", v)} className="w-40" />
      </FilterBar>
      {filters.user && <Alert tone="info" onClose={() => set("user", "")}>Showing the invoices of customer <b>#{filters.user}</b>.</Alert>}
      <SelectionBar count={sel.ids.length} noun="invoice" onClear={sel.clear} onDelete={() => setBulk(true)} />

      {forbidden(list.error) ? (
        <NoAccess what="Invoices" permission="view invoice" />
      ) : (
        <Panel title={list.data ? `${formatCount(list.data.count)} invoice${list.data.count === 1 ? "" : "s"}` : "Invoices"}>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(i) => i.id}
            loading={list.loading}
            error={list.data ? null : list.error}
            empty="No invoices match."
            onRowClick={(i) => router.push(`/business/invoices/${i.id}`)}
          />
          <Pager meta={list.data} onPage={setPage} />
        </Panel>
      )}

      {acting && (
        <ReasonModal
          title={`${ACTION_TEXT[acting.action].label} invoice ${acting.invoice.invoice_id}`}
          effect={actionEffect(acting.action, "invoice")}
          button={ACTION_TEXT[acting.action].label}
          danger={ACTION_TEXT[acting.action].danger}
          onClose={() => setActing(null)}
          run={async (reason) => {
            const res = await invoices.act(acting.invoice.id, acting.action, reason);
            setActing(null);
            setNotice({ tone: "success", text: res.message || "Invoice updated." });
            if (acting.action === "delete") sel.setMany([acting.invoice.id], false);
            list.reload();
          }}
        />
      )}
      {bulk && (
        <ReasonModal
          title={`Delete ${formatCount(sel.ids.length)} invoice${sel.ids.length === 1 ? "" : "s"}?`}
          effect={actionEffect("delete", "invoice")}
          button={`Delete ${formatCount(sel.ids.length)}`}
          danger
          onClose={() => setBulk(false)}
          run={async (reason) => {
            const res = await invoices.bulkDelete(sel.ids, reason);
            setBulk(false);
            sel.clear();
            setNotice({ tone: res.data.skipped_ids?.length ? "warning" : "success", text: bulkSummary(res.data, "invoice") });
            list.reload();
          }}
        />
      )}
    </>
  );
}
