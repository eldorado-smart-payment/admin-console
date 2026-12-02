"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { interswitchColumns } from "@/components/finance/journal";
import { BreakdownTable, DateRangeFields, PeriodNote, TotalsGrid } from "@/components/finance/Report";
import {
  Alert, DataTable, ExportButtons, FilterBar, Loading, PageHeader, Pager, Panel, SearchField, SelectField,
} from "@/components/ui/kit";
import {
  ENTRY_STATUSES, INTERSWITCH_SUMMARY_PATH, INTERSWITCH_TXN_PATH, SETTLEMENT_STATUSES, exportFile, getInterswitchSummary,
  listInterswitchTransactions,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const HEADLINE = ["gross_collected", "remitted_to_customers", "provider_fees", "settled_amount", "retained_after_remittance", "net_profit"];

export default function InterswitchPage() {
  const router = useRouter();
  const [range, setRange] = useState({ from: "", to: "" });
  const [byDay, setByDay] = useState(false);
  const summaryQuery = { ...range, group_by: byDay ? "day" : "" };
  const summary = useApi(() => getInterswitchSummary(summaryQuery), JSON.stringify(summaryQuery));

  const { filters, set, reset, page, setPage } = useFilters({ status: "", settlement_status: "", reference: "" });
  const txnFilters = { ...range, ...filters };
  const txnQuery = { ...txnFilters, page, page_size: 25 };
  const txns = useApi(() => listInterswitchTransactions(txnQuery), JSON.stringify(txnQuery));

  const setDate = (key: "from" | "to", value: string) => {
    setRange((r) => ({ ...r, [key]: value }));
    setPage(1);
  };

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Interswitch"]}
        title="Interswitch card top-ups"
        description="What customers were charged, what we credited them, what Interswitch charged us, and what it has settled."
        actions={<ExportButtons onExport={(fmt) => exportFile(INTERSWITCH_SUMMARY_PATH, summaryQuery, fmt, "interswitch-summary")} />}
      />
      <FilterBar>
        <DateRangeFields from={range.from} to={range.to} onChange={setDate} />
        <label className="flex items-center gap-2 text-body-sm pb-1.5">
          <input type="checkbox" checked={byDay} onChange={(e) => setByDay(e.target.checked)} /> Break down by day
        </label>
      </FilterBar>

      {summary.error ? (
        <Alert tone="error">{summary.error}</Alert>
      ) : !summary.data ? (
        <Loading />
      ) : (
        <>
          <PeriodNote period={summary.data.period} />
          {Number(summary.data.totals.settlement_variance ?? 0) !== 0 && (
            <Alert tone="warning">
              Settlement variance is not zero: Interswitch paid a different amount than its fees imply for settled top-ups.
            </Alert>
          )}
          <TotalsGrid totals={summary.data.totals} headline={HEADLINE} />
          {byDay && <BreakdownTable title="By day" rows={summary.data.breakdown} loading={summary.loading} />}
        </>
      )}

      <Panel
        title="Transactions"
        actions={<ExportButtons onExport={(fmt) => exportFile(INTERSWITCH_TXN_PATH, txnFilters, fmt, "interswitch-transactions")} />}
      >
        <div className="p-3 border-b border-outline-variant flex flex-wrap gap-3 items-end">
          <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={ENTRY_STATUSES} className="w-36" />
          <SelectField label="Settlement" value={filters.settlement_status} onChange={(v) => set("settlement_status", v)} options={SETTLEMENT_STATUSES} className="w-40" />
          <SearchField label="Reference" value={filters.reference} onChange={(v) => set("reference", v)} placeholder="Our or Interswitch reference" />
          <button className="text-secondary font-bold text-label-md hover:underline pb-1.5" onClick={reset}>Clear</button>
        </div>
        <DataTable
          columns={interswitchColumns}
          rows={txns.data?.data ?? []}
          rowKey={(e) => e.id}
          loading={txns.loading}
          error={txns.error}
          empty="No card top-ups match these filters."
          onRowClick={(e) => router.push(`/finance/journal/${e.id}`)}
        />
        <Pager meta={txns.data} onPage={setPage} />
      </Panel>
    </>
  );
}
