"use client";

/**
 * The bill payments dashboard, shared by the Bill Hub (/bill-payments) and the finance audit's
 * Bill audit overview. Everything on the page follows one "focus": period, provider, biller type
 * and biller. Clicking a provider card, a donut slice, a table row or a biller narrows the focus;
 * the chips at the top show it and clear it.
 */
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { BillersTab, ExceptionsTab, PROVIDER_LABEL, TransactionsTab, type TxnPreset } from "@/components/bills/BillLists";
import { BillChecks, HeadToHead, MixPanel, ProviderCards, TrendPanel, TypeLeaderboard, billChecks, typeLabel, type DailyPoint } from "@/components/bills/BillOverview";
import { PeriodPicker } from "@/components/finance/Report";
import { KpiCard, countFormat } from "@/components/finance/charts";
import { useBillerTypeOptions } from "@/components/finance/billAudit";
import { Icon } from "@/components/ui/Icon";
import { Alert, ExportButtons, FilterBar, Loading, PageHeader, SearchField, SelectField, monthToDate } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { formatMoney, toNumber } from "@/lib/format";
import { change, eachDay, previousRange, rangeLabel } from "@/lib/period";
import {
  BILL_AUDIT_SUMMARY_PATH, BILL_PROVIDERS, exportFile, getBillAuditSummary, getBillsReport, type BillAuditRow,
} from "@/lib/staffApi";
import { useApi, useDebounced, useFilters } from "@/lib/useApi";

type Tab = "overview" | "billers" | "transactions" | "exceptions";
const n = (v: unknown) => toNumber(v) ?? 0;
const pct = (v: number) => `${v.toFixed(2)}%`;

/** Daily totals from the bills report (`group_by=day` gives one row per day and biller type); null on 403. */
async function getDailyOrNull(q: { from: string; to: string; provider: string; category: string }) {
  try {
    const r = await getBillsReport({ ...q, group_by: "day" });
    const map = new Map<string, DailyPoint>();
    for (const row of r.breakdown) {
      const day = String(row.period ?? "").slice(0, 10);
      const p = map.get(day) ?? { day, count: 0, failed: 0, customer_paid: 0, revenue: 0, provider_cost: 0, net_profit: 0 };
      p.count += n(row.count);
      p.failed += n(row.failed_count);
      p.customer_paid += n(row.customer_paid ?? row.total_spent);
      p.revenue += n(row.customer_fee) + n(row.provider_commission);
      p.provider_cost += n(row.provider_cost);
      p.net_profit += n(row.net_profit);
      map.set(day, p);
    }
    return map;
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return null;
    throw err;
  }
}

export function BillDashboard({ crumbs, title, description, actions, tabs = true, catalogueHref, exceptionsHref }: {
  crumbs: string[];
  title: string;
  description: string;
  actions?: ReactNode;
  /** Show the Billers / Transactions / Exceptions tabs. Off where those have their own pages. */
  tabs?: boolean;
  catalogueHref?: string;
  /** Where "Review exceptions" goes when tabs are off. */
  exceptionsHref?: string;
}) {
  const router = useRouter();
  const { filters, set, reset } = useFilters({ ...monthToDate(), provider: "", biller_type: "", biller: "" });
  const [tab, setTab] = useState<Tab>("overview");
  const [preset, setPreset] = useState<TxnPreset>({});
  const types = useBillerTypeOptions();
  const biller = useDebounced(filters.biller);

  const focus = { ...filters, biller };
  const range = { from: filters.from, to: filters.to };
  const prev = previousRange(range);
  const prevFocus = { ...focus, ...prev };

  const summary = useApi(() => getBillAuditSummary(focus), `bills:sum:${JSON.stringify(focus)}`);
  const previous = useApi(() => getBillAuditSummary(prevFocus), `bills:sum:${JSON.stringify(prevFocus)}`);
  const dailyQuery = { ...range, provider: filters.provider, category: filters.biller_type };
  const daily = useApi(() => getDailyOrNull(dailyQuery), `bills:daily:${JSON.stringify(dailyQuery)}`);

  const s = summary.data;
  const t = s?.totals;
  const p = previous.data?.totals;
  const days = eachDay(range);
  const dailyData = daily.data;
  const spark = (f: (d: DailyPoint) => number) => (dailyData ? days.map((d) => { const x = dailyData.get(d); return x ? f(x) : 0; }) : undefined);

  const focusOn = (k: "provider" | "biller_type" | "biller", v: string) => {
    set(k, v);
    setTab("overview");
  };
  const showTransactions = (pr: TxnPreset) => {
    setPreset(pr);
    setTab("transactions");
  };
  const pickBiller = (r: BillAuditRow) => {
    set("biller_type", r.category ?? "");
    set("biller", r.biller ?? "");
    setTab("overview");
  };

  const openExceptions = s?.open_exceptions.reduce((sum, x) => sum + x.count, 0) ?? 0;

  const kpi = (label: string, val: (r: BillAuditRow) => number, opts: { up?: boolean; fmt?: (v: number) => string; spark?: (d: DailyPoint) => number; hint?: string } = {}) =>
    t && (
      <KpiCard
        label={label}
        value={val(t)}
        previous={p ? val(p) : null}
        pct={p ? change(val(t), val(p)) : null}
        upIsGood={opts.up ?? true}
        format={opts.fmt ?? formatMoney}
        spark={opts.spark ? spark(opts.spark) : undefined}
        hint={opts.hint}
        tone={label === "Net profit" && val(t) < 0 ? "bad" : undefined}
      />
    );

  const chips = [
    filters.provider && { k: "provider" as const, label: `Provider: ${PROVIDER_LABEL[filters.provider] ?? filters.provider}` },
    filters.biller_type && { k: "biller_type" as const, label: `Type: ${typeLabel(filters.biller_type)}` },
    filters.biller && { k: "biller" as const, label: `Biller: ${filters.biller}` },
  ].filter(Boolean) as { k: "provider" | "biller_type" | "biller"; label: string }[];

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        title={title}
        description={description}
        actions={
          <>
            {actions}
            <ExportButtons onExport={(fmt) => exportFile(BILL_AUDIT_SUMMARY_PATH, focus, fmt, "bill-payments-summary")} />
          </>
        }
      />

      <FilterBar onReset={reset}>
        <PeriodPicker from={filters.from} to={filters.to} onChange={(r) => { set("from", r.from); set("to", r.to); }} />
        <div className="flex gap-1 p-1 bg-surface-container-low rounded-lg w-fit" role="group" aria-label="Provider">
          {["", ...BILL_PROVIDERS].map((pv) => (
            <button
              key={pv || "all"}
              type="button"
              aria-pressed={filters.provider === pv}
              onClick={() => set("provider", pv)}
              className={`px-3 py-1.5 text-label-md font-bold rounded-md whitespace-nowrap ${filters.provider === pv ? "bg-primary text-on-primary" : "text-on-surface-variant hover:bg-surface-container"}`}
            >
              {pv ? PROVIDER_LABEL[pv] : "All providers"}
            </button>
          ))}
        </div>
        <SelectField label="Biller type" value={filters.biller_type} onChange={(v) => set("biller_type", v)} options={types} placeholder="All types" />
        <SearchField label="Biller" value={filters.biller} onChange={(v) => set("biller", v)} placeholder="e.g. IKEDC" className="w-full sm:w-56" />
      </FilterBar>

      <div className="flex flex-wrap items-center gap-2 text-body-sm text-on-surface-variant">
        <Icon name="date_range" className="text-[16px]" />
        <b className="text-primary">{rangeLabel(range)}</b> compared with {rangeLabel(prev)}
        {chips.map((c) => (
          <span key={c.k} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full bg-primary-fixed text-primary text-[12px] font-bold">
            {c.label}
            <button type="button" aria-label={`Clear ${c.label}`} onClick={() => set(c.k, "")} className="w-5 h-5 rounded-full hover:bg-primary/10 flex items-center justify-center">
              <Icon name="close" className="text-[14px]" />
            </button>
          </span>
        ))}
        {chips.length > 1 && (
          <button type="button" className="text-[12px] font-bold text-secondary hover:underline" onClick={() => chips.forEach((c) => set(c.k, ""))}>
            Clear focus
          </button>
        )}
      </div>

      {summary.error ? (
        <Alert tone="error">{summary.error}</Alert>
      ) : !s || !t ? (
        <Loading label="Loading bill payments..." />
      ) : (
        <div className={`space-y-4 sm:space-y-6 ${summary.loading ? "opacity-70 transition-opacity" : ""}`}>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {kpi("Bills", (r) => r.count, { fmt: countFormat, spark: (d) => d.count })}
            {kpi("Customer paid", (r) => n(r.customer_paid ?? r.total_spent), { spark: (d) => d.customer_paid, hint: "Bill value plus our fee" })}
            {kpi("Revenue", (r) => n(r.revenue), { spark: (d) => d.revenue, hint: "Our fees plus provider commission" })}
            {kpi("Provider cost", (r) => n(r.provider_cost), { up: false, spark: (d) => d.provider_cost })}
            {kpi("Net profit", (r) => n(r.net_profit), { spark: (d) => d.net_profit, hint: "Revenue less provider cost and cashback" })}
            {kpi("Failure rate", (r) => n(r.failure_rate), { up: false, fmt: pct, spark: (d) => (d.count + d.failed ? (d.failed / (d.count + d.failed)) * 100 : 0) })}
          </div>

          {tabs && (
            <div className="flex gap-1 border-b border-outline-variant overflow-x-auto" role="tablist">
              {(
                [
                  { v: "overview", label: "Overview", icon: "dashboard" },
                  { v: "billers", label: "Billers", icon: "storefront" },
                  { v: "transactions", label: "Transactions", icon: "receipt_long" },
                  { v: "exceptions", label: "Exceptions", icon: "report", badge: openExceptions },
                ] as { v: Tab; label: string; icon: string; badge?: number }[]
              ).map((x) => (
                <button
                  key={x.v}
                  type="button"
                  role="tab"
                  aria-selected={tab === x.v}
                  onClick={() => {
                    if (x.v === "transactions") setPreset({});
                    setTab(x.v);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-body-sm whitespace-nowrap border-b-2 -mb-px transition-colors ${
                    tab === x.v ? "border-secondary text-primary font-bold" : "border-transparent text-on-surface-variant hover:text-primary"
                  }`}
                >
                  <Icon name={x.icon} className="text-[18px]" />
                  {x.label}
                  {x.badge ? <span className="min-w-5 h-5 px-1 rounded-full bg-[#C62828] text-white text-[11px] font-bold flex items-center justify-center">{x.badge}</span> : null}
                </button>
              ))}
            </div>
          )}

          {tab === "overview" && (
            <>
              {!filters.provider && <ProviderCards rows={s.by_provider} active={filters.provider} onPick={(v) => focusOn("provider", v)} />}
              <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
                <div className="xl:col-span-2 min-w-0">
                  <TrendPanel days={days} daily={daily.data ?? null} dailyDenied={daily.data === null && !daily.loading && !daily.error} />
                </div>
                <BillChecks
                  checks={billChecks(s, {
                    exceptions: tabs ? () => setTab("exceptions") : () => exceptionsHref && router.push(exceptionsHref),
                    transactions: tabs ? showTransactions : () => undefined,
                    catalogueHref,
                  }).map((c) => (!tabs && c.onClick && c.key !== "exceptions" ? { ...c, onClick: undefined, href: undefined } : c))}
                />
              </div>
              <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
                <MixPanel types={s.by_biller_type} activeType={filters.biller_type} onType={(v) => focusOn("biller_type", v)} />
                {!filters.provider && s.comparison.length > 0 && (
                  <div className="xl:col-span-2 min-w-0">
                    <HeadToHead rows={s.comparison} onType={(v) => focusOn("biller_type", v)} />
                  </div>
                )}
              </div>
              <TypeLeaderboard rows={s.by_biller_type} activeType={filters.biller_type} onType={(v) => focusOn("biller_type", v)} />
            </>
          )}
          {tab === "billers" && <BillersTab focus={focus} onPick={pickBiller} />}
          {tab === "transactions" && <TransactionsTab key={JSON.stringify(preset)} focus={focus} preset={preset} />}
          {tab === "exceptions" && <ExceptionsTab provider={filters.provider} onChanged={summary.reload} />}
        </div>
      )}
    </>
  );
}
