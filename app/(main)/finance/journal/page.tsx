"use client";

import { useRouter } from "next/navigation";
import { journalColumns } from "@/components/finance/journal";
import {
  DataTable, ExportButtons, FilterBar, PageHeader, Pager, Panel, SearchField, SelectField, TextField,
} from "@/components/ui/kit";
import {
  ACCOUNT_ROLES, CHANNELS, COST_SOURCES, DIRECTIONS, ENTRY_KINDS, ENTRY_STATUSES, JOURNAL_PATH, PROVIDERS,
  SETTLEMENT_STATUSES, exportFile, listJournal,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

export default function JournalPage() {
  const router = useRouter();
  const { filters, set, reset, page, setPage } = useFilters({
    reference: "",
    provider: "",
    channel: "",
    category: "",
    direction: "",
    status: "",
    settlement_status: "",
    account_role: "",
    provider_cost_source: "",
    kind: "",
    user: "",
    date_from: "",
    date_to: "",
    min_amount: "",
    max_amount: "",
  });
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error } = useApi(() => listJournal(query), `journal-list:${JSON.stringify(query)}`);

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Journal"]}
        title="Journal"
        description="Every money movement with its fees, provider cost, profit and settlement state."
        actions={<ExportButtons onExport={(fmt) => exportFile(JOURNAL_PATH, filters, fmt, "finance-transactions")} />}
      />
      <FilterBar onReset={reset}>
        <SearchField label="Reference" value={filters.reference} onChange={(v) => set("reference", v)} placeholder="Our ref, provider ref or session ID" />
        <SelectField label="Provider" value={filters.provider} onChange={(v) => set("provider", v)} options={PROVIDERS} className="w-36" />
        <SelectField label="Channel" value={filters.channel} onChange={(v) => set("channel", v)} options={CHANNELS} />
        <TextField label="Biller type" value={filters.category} onChange={(v) => set("category", v.trim())} placeholder="AIRTIME" className="w-32" />
        <SelectField label="Direction" value={filters.direction} onChange={(v) => set("direction", v)} options={DIRECTIONS} className="w-32" />
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={ENTRY_STATUSES} className="w-32" />
        <SelectField label="Settlement" value={filters.settlement_status} onChange={(v) => set("settlement_status", v)} options={SETTLEMENT_STATUSES} className="w-36" />
        <SelectField label="Account role" value={filters.account_role} onChange={(v) => set("account_role", v)} options={ACCOUNT_ROLES} />
        <SelectField label="Cost source" value={filters.provider_cost_source} onChange={(v) => set("provider_cost_source", v)} options={COST_SOURCES} className="w-32" />
        <SelectField label="Kind" value={filters.kind} onChange={(v) => set("kind", v)} options={ENTRY_KINDS} className="w-28" />
        <TextField label="Customer ID" value={filters.user} onChange={(v) => set("user", v.trim())} className="w-28" />
        <TextField label="From" type="date" value={filters.date_from} onChange={(v) => set("date_from", v)} className="w-40" />
        <TextField label="To" type="date" value={filters.date_to} onChange={(v) => set("date_to", v)} className="w-40" />
        <TextField label="Min ₦" type="number" value={filters.min_amount} onChange={(v) => set("min_amount", v)} className="w-28" />
        <TextField label="Max ₦" type="number" value={filters.max_amount} onChange={(v) => set("max_amount", v)} className="w-28" />
      </FilterBar>
      <Panel>
        <DataTable
          columns={journalColumns}
          rows={data?.data ?? []}
          rowKey={(e) => e.id}
          loading={loading}
          error={error}
          empty="No journal entries match these filters."
          onRowClick={(e) => router.push(`/finance/journal/${e.id}`)}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}
