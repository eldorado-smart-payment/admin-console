"use client";

import Link from "next/link";
import { useState } from "react";
import { ExceptionModal } from "@/components/finance/ExceptionModal";
import { billHref } from "@/components/finance/billAudit";
import {
  DataTable, ExportButtons, FilterBar, PageHeader, Pager, Panel, SelectField, Tag, type Column,
} from "@/components/ui/kit";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  BILL_AUDIT_EXCEPTIONS_PATH, BILL_PROVIDERS, EXCEPTION_STATUSES, EXCEPTION_TYPES, exportFile, listBillAuditExceptions,
  resolveBillAuditException, type ReconException,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const columns: Column<ReconException>[] = [
  { key: "created_at", header: "Raised", className: "whitespace-nowrap", render: (x) => formatDateTime(x.created_at) },
  { key: "type", header: "Type", render: (x) => <Tag value={x.type} /> },
  { key: "provider", header: "Provider" },
  {
    key: "reference",
    header: "Reference",
    render: (x) =>
      x.entry ? (
        <Link href={billHref(x.entry)} className="font-mono text-[12px] text-primary font-bold hover:underline" onClick={(e) => e.stopPropagation()}>
          {x.entry_reference || x.reference || `#${x.entry}`}
        </Link>
      ) : (
        <span className="font-mono text-[12px]" title="On the provider's report, but we have no record of it">{x.reference || "—"}</span>
      ),
  },
  { key: "expected", header: "Expected", align: "right", className: "tabular-nums", render: (x) => formatMoney(x.expected) },
  { key: "actual", header: "Actual", align: "right", className: "tabular-nums", render: (x) => formatMoney(x.actual) },
  { key: "variance", header: "Variance", align: "right", className: "tabular-nums font-bold", render: (x) => formatMoney(x.variance) },
  { key: "status", header: "Status", render: (x) => <Tag value={x.status} /> },
];

export default function BillAuditExceptionsPage() {
  const { filters, set, reset, page, setPage } = useFilters({ status: "open", type: "", provider: "" });
  const [open, setOpen] = useState<ReconException | null>(null);
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error, reload } = useApi(() => listBillAuditExceptions(query), `bill-audit-exc:${JSON.stringify(query)}`);

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Bill audit", "Exceptions"]}
        title="Bill payment exceptions"
        description="Reconciliation differences on bill payments, including Flutterwave report lines we have no record of. Resolve or ignore each with a note."
        actions={<ExportButtons onExport={(fmt) => exportFile(BILL_AUDIT_EXCEPTIONS_PATH, filters, fmt, "bill-audit-exceptions")} />}
      />
      <FilterBar onReset={reset}>
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={EXCEPTION_STATUSES} placeholder={null} className="w-32" />
        <SelectField label="Type" value={filters.type} onChange={(v) => set("type", v)} options={EXCEPTION_TYPES} />
        <SelectField label="Provider" value={filters.provider} onChange={(v) => set("provider", v)} options={BILL_PROVIDERS} className="w-36" />
      </FilterBar>
      <Panel>
        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(x) => x.id}
          loading={loading}
          error={error}
          empty="No exceptions match these filters."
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
          onResolved={reload}
        />
      )}
    </>
  );
}
