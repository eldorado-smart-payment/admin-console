"use client";

import { useState } from "react";
import { ExceptionModal } from "@/components/finance/ExceptionModal";
import {
  DataTable, ExportButtons, FilterBar, PageHeader, Pager, Panel, SearchField, SelectField, Tag, TextField, type Column,
} from "@/components/ui/kit";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  EXCEPTIONS_PATH, EXCEPTION_STATUSES, EXCEPTION_TYPES, PROVIDERS, exportFile, listExceptions, type ReconException,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const columns: Column<ReconException>[] = [
  { key: "created_at", header: "Raised", className: "whitespace-nowrap", render: (x) => formatDateTime(x.created_at) },
  { key: "type", header: "Type", render: (x) => <Tag value={x.type} /> },
  { key: "provider", header: "Provider" },
  { key: "reference", header: "Reference", render: (x) => <span className="font-mono text-[12px]">{x.reference || x.entry_reference || "—"}</span> },
  { key: "expected", header: "Expected", align: "right", className: "tabular-nums", render: (x) => formatMoney(x.expected) },
  { key: "actual", header: "Actual", align: "right", className: "tabular-nums", render: (x) => formatMoney(x.actual) },
  { key: "variance", header: "Variance", align: "right", className: "tabular-nums font-bold", render: (x) => formatMoney(x.variance) },
  { key: "status", header: "Status", render: (x) => <Tag value={x.status} /> },
];

export default function ExceptionsPage() {
  const { filters, set, reset, page, setPage } = useFilters({
    status: "open",
    type: "",
    provider: "",
    reference: "",
    date_from: "",
    date_to: "",
  });
  const [openId, setOpenId] = useState<number | null>(null);
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error, reload } = useApi(() => listExceptions(query), JSON.stringify(query));

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Exceptions"]}
        title="Reconciliation exceptions"
        description="Differences between our records and provider reports. Resolve or ignore each one with a note."
        actions={<ExportButtons onExport={(fmt) => exportFile(EXCEPTIONS_PATH, filters, fmt, "finance-exceptions")} />}
      />
      <FilterBar onReset={reset}>
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={EXCEPTION_STATUSES} className="w-32" />
        <SelectField label="Type" value={filters.type} onChange={(v) => set("type", v)} options={EXCEPTION_TYPES} />
        <SelectField label="Provider" value={filters.provider} onChange={(v) => set("provider", v)} options={PROVIDERS} className="w-36" />
        <SearchField label="Reference" value={filters.reference} onChange={(v) => set("reference", v)} />
        <TextField label="From" type="date" value={filters.date_from} onChange={(v) => set("date_from", v)} className="w-40" />
        <TextField label="To" type="date" value={filters.date_to} onChange={(v) => set("date_to", v)} className="w-40" />
      </FilterBar>
      <Panel>
        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(x) => x.id}
          loading={loading}
          error={error}
          empty="No exceptions match these filters."
          onRowClick={(x) => setOpenId(x.id)}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
      {openId !== null && <ExceptionModal id={openId} onClose={() => setOpenId(null)} onResolved={reload} />}
    </>
  );
}
