"use client";

import { PeriodNote } from "@/components/finance/Report";
import { BillFilterFields, billRowColumns } from "@/components/finance/billAudit";
import { DataTable, ExportButtons, FilterBar, PageHeader, Panel, monthToDate } from "@/components/ui/kit";
import { BILL_AUDIT_BILLERS_PATH, exportFile, getBillAuditBillers } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

export default function BillAuditBillersPage() {
  const { filters, set, reset } = useFilters({ ...monthToDate(), provider: "", biller_type: "", biller: "" });
  const { data, loading, error } = useApi(() => getBillAuditBillers(filters), `bill-audit-billers:${JSON.stringify(filters)}`);

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Bill audit", "By biller"]}
        title="Bill audit by biller"
        description="One row per provider, biller type and biller, largest spend first."
        actions={<ExportButtons onExport={(fmt) => exportFile(BILL_AUDIT_BILLERS_PATH, filters, fmt, "bill-audit-billers")} />}
      />
      <FilterBar onReset={reset}>
        <BillFilterFields filters={filters} set={set} />
      </FilterBar>
      <PeriodNote period={data?.period} />
      <Panel title={data ? `Billers (${data.count})` : "Billers"}>
        <DataTable
          columns={billRowColumns(["provider", "category", "biller"])}
          rows={data?.billers ?? []}
          rowKey={(r, i) => `${r.provider}:${r.category}:${r.biller}:${i}`}
          loading={loading}
          error={error}
          empty="No bill payments in this period."
        />
      </Panel>
    </>
  );
}
