"use client";

import { BreakdownTable, DateRangeFields, PeriodNote, TotalsGrid } from "@/components/finance/Report";
import { Alert, ExportButtons, FilterBar, Loading, PageHeader, SelectField, TextField } from "@/components/ui/kit";
import { BILLS_PATH, exportFile, getBillsReport } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const GROUP_BY = [
  { value: "category", label: "Biller type" },
  { value: "biller", label: "Biller type + biller" },
  { value: "provider", label: "Provider + biller type" },
  { value: "day", label: "Day + biller type" },
];
const HEADLINE = ["count", "total_spent", "revenue", "gross_profit", "cashback_cost", "net_profit"];

export default function BillsReportPage() {
  const { filters, set, reset } = useFilters({ from: "", to: "", provider: "", category: "", group_by: "category" });
  const { data, loading, error } = useApi(() => getBillsReport(filters), JSON.stringify(filters));

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Bills"]}
        title="Bills by biller type"
        description="What customers spent on bill payments and what we earned. Failed, reversed and pending bills carry no fees or profit."
        actions={<ExportButtons onExport={(fmt) => exportFile(BILLS_PATH, filters, fmt, "finance-bills")} />}
      />
      <FilterBar onReset={reset}>
        <DateRangeFields from={filters.from} to={filters.to} onChange={set} />
        <SelectField label="Provider" value={filters.provider} onChange={(v) => set("provider", v)} options={["9psb", "flutterwave"]} className="w-36" />
        <TextField label="Biller type" value={filters.category} onChange={(v) => set("category", v.trim())} placeholder="e.g. AIRTIME" className="w-36" />
        <SelectField label="Group by" value={filters.group_by} onChange={(v) => set("group_by", v)} options={GROUP_BY} placeholder={null} className="w-48" />
      </FilterBar>

      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <PeriodNote period={data.period} />
          <TotalsGrid totals={data.totals} headline={HEADLINE} />
          <BreakdownTable rows={data.breakdown} loading={loading} />
        </>
      )}
    </>
  );
}
