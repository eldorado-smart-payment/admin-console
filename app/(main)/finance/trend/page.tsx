"use client";

import { BreakdownTable, DateRangeFields } from "@/components/finance/Report";
import { ExportButtons, FilterBar, PageHeader, SelectField } from "@/components/ui/kit";
import { PROVIDERS, TREND_PATH, exportFile, getFinanceTrend } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

export default function FinanceTrendPage() {
  const { filters, set, reset } = useFilters({ from: "", to: "", provider: "" });
  const { data, loading, error } = useApi(() => getFinanceTrend(filters), JSON.stringify(filters));

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Daily trend"]}
        title="Daily trend"
        description="Daily summary rows, one per date, provider, channel and direction. Defaults to month to date."
        actions={<ExportButtons onExport={(fmt) => exportFile(TREND_PATH, filters, fmt, "finance-daily-trend")} />}
      />
      <FilterBar onReset={reset}>
        <DateRangeFields from={filters.from} to={filters.to} onChange={set} />
        <SelectField label="Provider" value={filters.provider} onChange={(v) => set("provider", v)} options={PROVIDERS} className="w-36" />
      </FilterBar>
      <BreakdownTable title="Daily rows" rows={data ?? []} loading={loading} error={error} />
    </>
  );
}
