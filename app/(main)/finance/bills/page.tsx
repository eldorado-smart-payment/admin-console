"use client";

import { BreakdownTable, PeriodNote, PeriodPicker, TotalsGrid } from "@/components/finance/Report";
import { RankBars } from "@/components/finance/charts";
import { num } from "@/components/finance/overview";
import { Alert, ExportButtons, FilterBar, Loading, PageHeader, Panel, SelectField, TextField, monthToDate } from "@/components/ui/kit";
import { formatMoney } from "@/lib/format";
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
  const { filters, set, reset } = useFilters({ ...monthToDate(), provider: "", category: "", group_by: "category" });
  const { data, loading, error } = useApi(() => getBillsReport(filters), `bills-report:${JSON.stringify(filters)}`);

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Bills"]}
        title="Bills by biller type"
        description="What customers spent on bill payments and what we earned. Failed, reversed and pending bills carry no fees or profit."
        actions={<ExportButtons onExport={(fmt) => exportFile(BILLS_PATH, filters, fmt, "finance-bills")} />}
      />
      <FilterBar onReset={reset}>
        <PeriodPicker from={filters.from} to={filters.to} onChange={(r) => { set("from", r.from); set("to", r.to); }} />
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
          {filters.group_by === "category" && data.breakdown.length > 0 && (
            <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
              <Panel title="Where customers spend">
                <RankBars
                  items={[...data.breakdown]
                    .sort((a, b) => num(b, "total_spent") - num(a, "total_spent"))
                    .slice(0, 8)
                    .map((r) => ({ label: String(r.category ?? "Uncategorised"), value: num(r, "total_spent"), sub: `${num(r, "count").toLocaleString("en-NG")} bills` }))}
                />
              </Panel>
              <Panel title="Where we earn">
                <RankBars
                  items={[...data.breakdown]
                    .sort((a, b) => num(b, "net_profit") - num(a, "net_profit"))
                    .slice(0, 8)
                    .map((r) => ({ label: String(r.category ?? "Uncategorised"), value: num(r, "net_profit"), sub: `Revenue ${formatMoney(num(r, "revenue"))}` }))}
                />
              </Panel>
            </div>
          )}
          <BreakdownTable rows={data.breakdown} loading={loading} onRowClick={(r) => filters.group_by === "category" && r.category && set("category", String(r.category))} />
        </>
      )}
    </>
  );
}
