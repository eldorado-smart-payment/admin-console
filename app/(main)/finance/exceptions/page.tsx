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

/** Days since the exception was raised; older open ones are flagged. */
function Age({ from, now, open }: { from: string; now: number; open: boolean }) {
  const days = Math.max(0, Math.floor((now - new Date(from).getTime()) / 86_400_000));
  const cls = !open ? "text-outline" : days >= 7 ? "bg-[#FFEBEE] text-[#C62828]" : days >= 3 ? "bg-[#FFF3E0] text-[#B26A00]" : "bg-surface-container text-on-surface-variant";
  return <span className={`px-1.5 py-0.5 rounded text-[11px] font-bold tabular-nums ${cls}`}>{days === 0 ? "today" : `${days}d`}</span>;
}

const columnsAt = (now: number): Column<ReconException>[] => [
  { key: "created_at", header: "Raised", className: "whitespace-nowrap", render: (x) => formatDateTime(x.created_at) },
  { key: "age", header: "Age", render: (x) => <Age from={x.created_at} now={now} open={x.status === "open"} /> },
  { key: "type", header: "Type", render: (x) => <Tag value={x.type} /> },
  { key: "provider", header: "Provider" },
  { key: "reference", header: "Reference", render: (x) => <span className="font-mono text-[12px]">{x.reference || x.entry_reference || "—"}</span> },
  { key: "expected", header: "Expected", align: "right", className: "tabular-nums", render: (x) => formatMoney(x.expected) },
  { key: "actual", header: "Actual", align: "right", className: "tabular-nums", render: (x) => formatMoney(x.actual) },
  {
    key: "variance",
    header: "Variance",
    align: "right",
    className: "tabular-nums font-bold",
    render: (x) => <span className={Number(x.variance) < 0 ? "text-error" : Number(x.variance) > 0 ? "text-[#B26A00]" : ""}>{formatMoney(x.variance)}</span>,
  },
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
  const { data, loading, error, reload } = useApi(() => listExceptions(query), `exceptions:${JSON.stringify(query)}`);
  const [now] = useState(() => Date.now());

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
      <OpenQueue active={filters.status === "open" ? filters.provider : null} onPick={(p) => { set("status", "open"); set("provider", p); }} />
      <Panel>
        <DataTable
          columns={columnsAt(now)}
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

/** Open exceptions per provider: the audit work queue at a glance. Click one to filter. */
function OpenQueue({ active, onPick }: { active: string | null; onPick: (provider: string) => void }) {
  const { data } = useApi(
    () =>
      Promise.all(
        ["", ...PROVIDERS].map((p) =>
          listExceptions({ status: "open", provider: p || undefined, page_size: 1 })
            .then((r) => [p, r.count] as const)
            .catch(() => [p, null] as const),
        ),
      ),
    "exceptions:open-queue",
  );
  if (!data) return null;
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {data.map(([p, n]) => (
        <button
          key={p || "all"}
          type="button"
          onClick={() => onPick(p)}
          className={`text-left bg-white rounded-xl border p-4 transition-colors hover:border-primary ${active === p ? "border-primary ring-1 ring-primary" : "border-outline-variant"} ${n ? "border-l-4 border-l-[#f0bf56]" : ""}`}
        >
          <p className="text-[10px] text-outline uppercase tracking-wider font-bold">{p ? `${p} open` : "All open"}</p>
          <p className="text-headline-md font-bold text-primary tabular-nums">{n === null ? "—" : n}</p>
          <p className="text-[11px] text-on-surface-variant">{n ? "Waiting for review" : n === 0 ? "Clear" : "Couldn't load"}</p>
        </button>
      ))}
    </div>
  );
}
