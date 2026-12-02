"use client";

import Link from "next/link";
import { useState } from "react";
import { PeriodNote } from "@/components/finance/Report";
import { BillFilterFields, PullBillSettlementsModal, billRowColumns } from "@/components/finance/billAudit";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, ExportButtons, FilterBar, Loading, NoticeBar, PageHeader, Panel, StatCard, Tag, btnSecondary,
  monthToDate, type Column, type Notice,
} from "@/components/ui/kit";
import { errorMessage, formatCount, formatMoney, formatPercent, labelize } from "@/lib/format";
import {
  BILL_AUDIT_SUMMARY_PATH, BILL_PROVIDERS, exportFile, getBillAuditSummary, refreshBillerCatalogue,
  type BillProviderComparison,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const comparisonColumns: Column<BillProviderComparison>[] = [
  { key: "biller_type", header: "Biller type", className: "font-bold text-primary whitespace-nowrap" },
  ...BILL_PROVIDERS.map((p) => ({
    key: p,
    header: p,
    render: (row: BillProviderComparison) => {
      const s = row.providers.find((x) => x.provider === p);
      if (!s) return <span className="text-outline">Not used</span>;
      const best = row.best_provider === p;
      return (
        <div className={`text-[12px] tabular-nums whitespace-nowrap ${best ? "font-bold" : ""}`}>
          <p>Margin {formatPercent(s.net_margin_rate)} · Failures {formatPercent(s.failure_rate)}</p>
          <p className="text-outline font-normal">
            {formatCount(s.count)} bills · {formatMoney(s.total_spent)} · net {formatMoney(s.net_profit)}
          </p>
        </div>
      );
    },
  })),
  {
    key: "best_provider",
    header: "Best",
    render: (row) => (row.best_provider ? <Tag tone="green">{row.best_provider}</Tag> : <span className="text-outline">—</span>),
  },
];

export default function BillAuditOverviewPage() {
  const { filters, set, reset } = useFilters({ ...monthToDate(), provider: "", biller_type: "", biller: "" });
  const { data, loading, error } = useApi(() => getBillAuditSummary(filters), JSON.stringify(filters));
  const [pulling, setPulling] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const refreshBillers = async () => {
    if (!window.confirm("Reload 9PSB's biller catalogue and re-categorise existing 9PSB bills? This runs in the background.")) return;
    setRefreshing(true);
    setNotice(null);
    try {
      const res = await refreshBillerCatalogue();
      setNotice({ tone: "success", text: `Biller catalogue refresh queued (task ${res.data.task_id}).` });
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
    } finally {
      setRefreshing(false);
    }
  };

  const t = data?.totals;

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Bill audit"]}
        title="Bill payment audit"
        description="Bill payments by provider and biller type: spend, margin, failures and settlement. Click a provider or biller type row to filter by it."
        actions={
          <>
            <button className={btnSecondary} onClick={() => setPulling(true)}>
              <Icon name="cloud_download" className="text-[16px]" /> Pull settlements
            </button>
            <button className={btnSecondary} disabled={refreshing} onClick={refreshBillers}>
              <Icon name="sync" className="text-[16px]" /> {refreshing ? "Queueing…" : "Refresh billers"}
            </button>
            <ExportButtons onExport={(fmt) => exportFile(BILL_AUDIT_SUMMARY_PATH, filters, fmt, "bill-audit-provider-biller-type")} />
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <BillFilterFields filters={filters} set={set} />
      </FilterBar>

      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : !data || !t ? (
        <Loading label="Loading bill audit..." />
      ) : (
        <div className={`space-y-4 sm:space-y-6 ${loading ? "opacity-60" : ""}`}>
          <PeriodNote period={data.period} />

          {data.uncategorised_count > 0 && (
            <Alert tone="warning">
              <b>{formatCount(data.uncategorised_count)}</b> bill{data.uncategorised_count === 1 ? " is" : "s are"} uncategorised:
              their 9PSB biller isn&apos;t in the biller catalogue yet. Use <b>Refresh billers</b>, or correct the type in Django admin.
            </Alert>
          )}
          {data.open_exceptions.length > 0 && (
            <Alert tone="warning">
              Open exceptions:{" "}
              {data.open_exceptions.map((x) => `${x.provider} ${labelize(x.type)} (${x.count})`).join(", ")}.{" "}
              <Link href="/finance/bill-audit/exceptions" className="font-bold underline">Review exceptions</Link>
            </Alert>
          )}

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatCard label="Bills" value={formatCount(t.count)} sub={`${formatCount(t.failed_count)} failed · ${formatCount(t.pending_count)} pending`} />
            <StatCard label="Total spent" value={formatMoney(t.total_spent)} sub={`Average ${formatMoney(t.average_bill)}`} />
            <StatCard label="Revenue" value={formatMoney(t.revenue)} sub={`Commission ${formatPercent(t.commission_rate)}`} />
            <StatCard label="Net profit" value={formatMoney(t.net_profit)} tone={Number(t.net_profit) < 0 ? "bad" : undefined} sub={`Margin ${formatPercent(t.net_margin_rate)}`} />
            <StatCard label="Failure rate" value={formatPercent(t.failure_rate)} sub={formatMoney(t.failed_amount)} tone={Number(t.failure_rate) >= 5 ? "warn" : undefined} />
            <StatCard
              label="Unsettled"
              value={formatCount(t.unsettled_count)}
              sub={`${formatMoney(t.unsettled_amount)} · ${formatCount(t.mismatch_count)} mismatched`}
              tone={t.unsettled_count > 0 ? "warn" : undefined}
            />
          </div>

          <Panel title="By provider">
            <DataTable
              columns={billRowColumns(["provider"])}
              rows={data.by_provider}
              rowKey={(r, i) => r.provider ?? i}
              empty="No bill payments in this period."
              onRowClick={(r) => r.provider && set("provider", r.provider)}
            />
          </Panel>

          <Panel title="By biller type">
            <DataTable
              columns={billRowColumns(["category"])}
              rows={data.by_biller_type}
              rowKey={(r, i) => r.category ?? i}
              empty="No bill payments in this period."
              onRowClick={(r) => r.category && set("biller_type", r.category)}
            />
          </Panel>

          <Panel title="Provider comparison">
            <p className="px-4 pt-3 text-[12px] text-on-surface-variant">
              The best provider has the highest net margin for that biller type; ties go to fewer failures. Shown only where both providers were used.
            </p>
            <DataTable
              columns={comparisonColumns}
              rows={data.comparison}
              rowKey={(r) => r.biller_type}
              empty="No biller type was handled by more than one provider."
            />
          </Panel>

          <Panel title="Provider × biller type">
            <DataTable
              columns={billRowColumns(["provider", "category"])}
              rows={data.matrix}
              rowKey={(r, i) => `${r.provider}:${r.category}:${i}`}
              empty="No bill payments in this period."
            />
          </Panel>
        </div>
      )}

      {pulling && (
        <PullBillSettlementsModal
          onClose={() => setPulling(false)}
          onQueued={(text) => {
            setPulling(false);
            setNotice({ tone: "success", text });
          }}
        />
      )}
    </>
  );
}
