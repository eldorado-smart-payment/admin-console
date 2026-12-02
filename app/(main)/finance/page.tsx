"use client";

import { BreakdownTable, DateRangeFields, PeriodNote, TotalsGrid } from "@/components/finance/Report";
import {
  Alert, DataTable, ExportButtons, FilterBar, Loading, PageHeader, Panel, SelectField, StatCard,
} from "@/components/ui/kit";
import { formatDateTime, formatMoney, labelize } from "@/lib/format";
import {
  CHANNELS, DIRECTIONS, PROVIDERS, SUMMARY_PATH, exportFile, getFinanceSummary, getFloatPosition, type FloatPosition,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const GROUP_BY = ["provider", "channel", "direction", "account_role", "day", "month"];
const HEADLINE = ["gross", "net_inflow", "revenue", "gross_profit", "net_profit", "unsettled_amount"];

export default function FinanceSummaryPage() {
  const { filters, set, reset } = useFilters({ from: "", to: "", provider: "", channel: "", direction: "", group_by: "provider" });
  const { data, loading, error } = useApi(() => getFinanceSummary(filters), JSON.stringify(filters));

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Summary"]}
        title="Finance summary"
        description="Money moved, fees earned and settlement position across providers. Defaults to month to date; results are cached for 5 minutes."
        actions={<ExportButtons onExport={(fmt) => exportFile(SUMMARY_PATH, filters, fmt, "finance-summary")} />}
      />
      <FilterBar onReset={reset}>
        <DateRangeFields from={filters.from} to={filters.to} onChange={set} />
        <SelectField label="Provider" value={filters.provider} onChange={(v) => set("provider", v)} options={PROVIDERS} className="w-36" />
        <SelectField label="Channel" value={filters.channel} onChange={(v) => set("channel", v)} options={CHANNELS} />
        <SelectField label="Direction" value={filters.direction} onChange={(v) => set("direction", v)} options={DIRECTIONS} className="w-32" />
        <SelectField label="Group by" value={filters.group_by} onChange={(v) => set("group_by", v)} options={GROUP_BY} placeholder="None" className="w-36" />
      </FilterBar>

      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <PeriodNote period={data.period} />
          <TotalsGrid totals={data.totals} headline={HEADLINE} />
          {filters.group_by && <BreakdownTable rows={data.breakdown} loading={loading} />}
        </>
      )}

      <FloatPositionPanel />
    </>
  );
}

function FloatPositionPanel() {
  const { data, loading, error, reload } = useApi(getFloatPosition, "float-position");
  return (
    <Panel
      title="Float position"
      actions={<button className="text-secondary font-bold text-label-md hover:underline" onClick={reload}>Refresh</button>}
    >
      {error ? (
        <div className="p-4"><Alert tone="error">{error}</Alert></div>
      ) : loading && !data ? (
        <Loading />
      ) : data ? (
        <FloatPositionBody data={data} />
      ) : null}
    </Panel>
  );
}

function FloatPositionBody({ data }: { data: FloatPosition }) {
  const liability = data.customer_liability;
  return (
    <div className="p-4 space-y-4">
      <p className="text-body-sm text-on-surface-variant">
        Latest balances held at providers compared with what we owe customers. A negative variance means provider balances don&apos;t cover customer funds.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <StatCard label="Held at providers" value={formatMoney(data.provider_total)} />
        <StatCard
          label="Owed to customers"
          value={formatMoney(liability.total)}
          sub={`Wallets ${formatMoney(liability.wallet_ledger_balance)} · pending debits ${formatMoney(liability.pending_debits)} · cashback ${formatMoney(liability.cashback_balance)}`}
        />
        <StatCard label="Variance" value={formatMoney(data.variance)} tone={Number(data.variance) < 0 ? "bad" : "good"} />
      </div>
      <div className="border border-outline-variant rounded-lg overflow-hidden">
        <DataTable
          columns={[
            { key: "provider", header: "Provider" },
            { key: "account_role", header: "Account", render: (b) => labelize(b.account_role) },
            { key: "account_number", header: "Account number", render: (b) => <span className="font-mono">{b.account_number || "—"}</span> },
            { key: "balance", header: "Balance", align: "right", className: "tabular-nums", render: (b) => formatMoney(b.balance) },
            { key: "taken_at", header: "As of", render: (b) => formatDateTime(b.taken_at) },
          ]}
          rows={data.provider_balances}
          rowKey={(b, i) => `${b.provider}-${b.account_role}-${i}`}
          empty="No provider balance snapshots yet."
        />
      </div>
    </div>
  );
}
