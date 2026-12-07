"use client";

import { useState } from "react";
import { ExceptionModal } from "@/components/finance/ExceptionModal";
import { DataTable, FilterBar, Pager, Panel, SelectField, Tag, type Column } from "@/components/ui/kit";
import { formatDateTime, formatMoney } from "@/lib/format";
import { listExceptions, type ReconException } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const exceptionColumns: Column<ReconException>[] = [
  { key: "created_at", header: "Raised", className: "whitespace-nowrap", render: (x) => formatDateTime(x.created_at) },
  { key: "type", header: "Type", render: (x) => <Tag value={x.type} /> },
  { key: "reference", header: "Reference", render: (x) => <span className="font-mono text-[12px]">{x.reference || x.entry_reference || "—"}</span> },
  { key: "variance", header: "Variance", align: "right", className: "tabular-nums font-bold", render: (x) => formatMoney(x.variance) },
  { key: "status", header: "Status", render: (x) => <Tag value={x.status} /> },
];

export function ProviderExceptions({ provider }: { provider: string }) {
  const { filters, set, page, setPage } = useFilters({ status: "open" });
  const [openId, setOpenId] = useState<number | null>(null);
  const query = { ...filters, provider, page, page_size: 25 };
  const { data, loading, error, reload } = useApi(() => listExceptions(query), `hub-exc:${JSON.stringify(query)}`);
  return (
    <>
      <FilterBar>
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={["open", "resolved", "ignored"]} placeholder={null} className="w-36" />
      </FilterBar>
      <Panel>
        <DataTable columns={exceptionColumns} rows={data?.data ?? []} rowKey={(x) => x.id} loading={loading} error={error} empty="No exceptions." onRowClick={(x) => setOpenId(x.id)} />
        <Pager meta={data} onPage={setPage} />
      </Panel>
      {openId !== null && <ExceptionModal id={openId} onClose={() => setOpenId(null)} onResolved={reload} />}
    </>
  );
}
