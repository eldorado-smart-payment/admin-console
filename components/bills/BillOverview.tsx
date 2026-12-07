"use client";

/** The Bill dashboard's overview tab: providers, daily trend, biller-type mix, leaderboard, head-to-head and checks. */
import { useState } from "react";
import { PROVIDER_LABEL } from "@/components/bills/BillLists";
import { CATEGORY_COLORS, Donut, RatePill, SERIES_COLORS, ShareBar, TrendChart, countFormat, type Series } from "@/components/finance/charts";
import { AuditChecks, type Check } from "@/components/finance/overview";
import { Segments } from "@/components/hubs/parts";
import { Icon } from "@/components/ui/Icon";
import { DataTable, Loading, Panel, type Column } from "@/components/ui/kit";
import { formatCount, formatMoney, formatPercent, labelize, toNumber } from "@/lib/format";
import type { BillAuditRow, BillAuditSummary, BillProviderComparison } from "@/lib/staffApi";

const n = (v: unknown) => toNumber(v) ?? 0;
export const typeLabel = (t: string | null | undefined) => (t ? labelize(t.toLowerCase()) : "Uncategorised");
const paid = (r: Pick<BillAuditRow, "customer_paid" | "total_spent">) => n(r.customer_paid ?? r.total_spent);

export type DailyPoint = { day: string; count: number; failed: number; customer_paid: number; revenue: number; provider_cost: number; net_profit: number };

/** Colour per biller type, by share of spend, so the donut, legend and table agree. */
export function typeColors(rows: BillAuditRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  [...rows].sort((a, b) => paid(b) - paid(a)).forEach((r, i) => (out[r.category ?? ""] = i < 7 ? CATEGORY_COLORS[i] : "#cbd5e1"));
  return out;
}

export function ProviderCards({ rows, active, onPick }: { rows: BillAuditRow[]; active: string; onPick: (provider: string) => void }) {
  if (rows.length < 2) return null;
  const total = rows.reduce((s, r) => s + paid(r), 0);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {rows.map((r) => {
        const p = r.provider ?? "";
        const share = total ? (paid(r) / total) * 100 : 0;
        return (
          <button
            key={p}
            type="button"
            onClick={() => onPick(active === p ? "" : p)}
            className={`text-left bg-white rounded-xl border p-4 transition-all hover:shadow-md hover:border-primary ${active === p ? "border-primary ring-2 ring-primary/20" : "border-outline-variant"}`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="flex items-center gap-2 font-bold text-primary">
                <span className="w-8 h-8 rounded-lg bg-primary-fixed flex items-center justify-center"><Icon name="account_balance" className="text-[18px]" /></span>
                {PROVIDER_LABEL[p] ?? p}
              </span>
              <span className="text-[11px] text-on-surface-variant">{share.toFixed(1)}% of spend</span>
            </div>
            <div className="h-1.5 bg-surface-container rounded-full overflow-hidden mb-3">
              <div className="h-full bg-primary rounded-full" style={{ width: `${share}%` }} />
            </div>
            <div className="grid grid-cols-3 gap-2 text-[12px]">
              <Figure label="Customer paid" value={formatMoney(paid(r))} />
              <Figure label="Net profit" value={formatMoney(r.net_profit)} tone={n(r.net_profit) < 0 ? "bad" : "good"} />
              <Figure label="Failures" value={<RatePill value={r.failure_rate} good={2} bad={5} higherIsBetter={false} />} />
            </div>
            <p className="mt-2 text-[11px] text-outline">{formatCount(r.count)} bills · margin {formatPercent(r.net_margin_rate)} · {active === p ? "click to show all" : "click to focus"}</p>
          </button>
        );
      })}
    </div>
  );
}

function Figure({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase font-bold text-outline">{label}</p>
      <p className={`font-bold tabular-nums truncate ${tone === "bad" ? "text-error" : tone === "good" ? "text-[#2E7D32]" : "text-primary"}`}>{value}</p>
    </div>
  );
}

type ChartView = "earnings" | "spend" | "volume";

export function TrendPanel({ days, daily, dailyDenied }: { days: string[]; daily: Map<string, DailyPoint> | null; dailyDenied: boolean }) {
  const [view, setView] = useState<ChartView>("earnings");
  const v = (k: keyof DailyPoint) => days.map((d) => Number(daily?.get(d)?.[k] ?? 0));
  // Spend is in millions and earnings in thousands, so they get separate views rather than one squashed axis.
  const series: Series[] =
    view === "earnings"
      ? [
          { key: "revenue", label: "Revenue", color: SERIES_COLORS.navy, values: v("revenue") },
          { key: "provider_cost", label: "Provider cost", color: SERIES_COLORS.red, values: v("provider_cost") },
          { key: "net_profit", label: "Net profit", color: SERIES_COLORS.green, values: v("net_profit") },
        ]
      : view === "spend"
        ? [{ key: "customer_paid", label: "Customer paid", color: SERIES_COLORS.gold, values: v("customer_paid") }]
        : [
            { key: "count", label: "Completed", color: SERIES_COLORS.navy, values: v("count") },
            { key: "failed", label: "Failed or reversed", color: SERIES_COLORS.red, values: v("failed") },
          ];
  return (
    <Panel
      title="Day by day"
      actions={
        <Segments<ChartView>
          value={view}
          onChange={setView}
          options={[
            { value: "earnings", label: "Earnings" },
            { value: "spend", label: "Spend" },
            { value: "volume", label: "Volume" },
          ]}
        />
      }
    >
      {dailyDenied ? (
        <p className="p-8 text-center text-body-sm text-on-surface-variant">The daily chart needs the <b>view financial audit</b> permission.</p>
      ) : !daily ? (
        <Loading />
      ) : (
        <TrendChart days={days} series={series} format={view === "volume" ? countFormat : formatMoney} height={260} />
      )}
    </Panel>
  );
}

export function MixPanel({ types, activeType, onType }: { types: BillAuditRow[]; activeType: string; onType: (t: string) => void }) {
  const colors = typeColors(types);
  return (
    <Panel
      title="Spend by biller type"
      actions={activeType && <button type="button" className="text-[12px] font-bold text-secondary hover:underline" onClick={() => onType("")}>Show all</button>}
    >
      <Donut
        items={types.map((r) => ({ key: r.category ?? "", label: typeLabel(r.category), value: paid(r), color: colors[r.category ?? ""] }))}
        active={activeType || undefined}
        onPick={(k) => onType(k === activeType ? "" : k)}
        centerLabel="Customer paid"
      />
      <p className="px-4 pb-3 -mt-2 text-[11px] text-outline">Click a type to focus the whole page on it.</p>
    </Panel>
  );
}

export function TypeLeaderboard({ rows, activeType, onType }: { rows: BillAuditRow[]; activeType: string; onType: (t: string) => void }) {
  const colors = typeColors(rows);
  const totalPaid = rows.reduce((s, r) => s + Math.max(0, paid(r)), 0);
  const totalNet = rows.reduce((s, r) => s + Math.max(0, n(r.net_profit)), 0);
  const columns: Column<BillAuditRow>[] = [
    {
      key: "category",
      header: "Biller type",
      sortValue: (r) => typeLabel(r.category),
      render: (r) => (
        <span className="inline-flex items-center gap-2 font-bold text-primary whitespace-nowrap">
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: colors[r.category ?? ""] }} />
          {typeLabel(r.category)}
          {activeType === r.category && <Icon name="filter_alt" className="text-[14px] text-secondary" />}
        </span>
      ),
    },
    { key: "count", header: "Bills", align: "right", className: "tabular-nums", sortValue: (r) => r.count, render: (r) => formatCount(r.count) },
    { key: "customer_paid", header: "Customer paid", align: "right", sortValue: paid, render: (r) => <ShareBar value={paid(r)} total={totalPaid}>{formatMoney(paid(r))}</ShareBar> },
    { key: "revenue", header: "Revenue", align: "right", className: "tabular-nums whitespace-nowrap", sortValue: (r) => n(r.revenue), render: (r) => formatMoney(r.revenue) },
    { key: "provider_cost", header: "Provider cost", align: "right", className: "tabular-nums whitespace-nowrap", sortValue: (r) => n(r.provider_cost), render: (r) => formatMoney(r.provider_cost) },
    {
      key: "net_profit",
      header: "Net profit",
      align: "right",
      sortValue: (r) => n(r.net_profit),
      render: (r) => (
        <ShareBar value={n(r.net_profit)} total={totalNet} color="#2e7d32">
          <span className={n(r.net_profit) < 0 ? "text-error font-bold" : "font-bold"}>{formatMoney(r.net_profit)}</span>
        </ShareBar>
      ),
    },
    { key: "net_margin_rate", header: "Margin", align: "right", sortValue: (r) => r.net_margin_rate, render: (r) => <RatePill value={r.net_margin_rate} good={1} bad={0} /> },
    { key: "failure_rate", header: "Failures", align: "right", sortValue: (r) => r.failure_rate, render: (r) => <RatePill value={r.failure_rate} good={2} bad={5} higherIsBetter={false} /> },
    {
      key: "unsettled",
      header: "Unsettled",
      align: "right",
      sortValue: (r) => r.unsettled_count,
      render: (r) => (
        <span className={`tabular-nums whitespace-nowrap ${r.unsettled_count ? "text-[#B26A00] font-bold" : "text-outline"}`}>
          {formatCount(r.unsettled_count)}
          {r.mismatch_count > 0 && <span className="block text-[10px] text-error">{r.mismatch_count} mismatched</span>}
        </span>
      ),
    },
  ];
  return (
    <Panel title="Biller types" actions={<span className="text-[11px] text-outline">Click a header to sort · click a row to focus</span>}>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r, i) => r.category ?? `u${i}`}
        empty="No bill payments in this period."
        onRowClick={(r) => onType(r.category === activeType ? "" : r.category ?? "")}
      />
    </Panel>
  );
}

/** Per biller type, both providers side by side with the better one marked. */
export function HeadToHead({ rows, onType }: { rows: BillProviderComparison[]; onType: (t: string) => void }) {
  if (rows.length === 0) return null;
  return (
    <Panel title="9PSB vs Flutterwave" actions={<span className="text-[11px] text-outline">Best = highest net margin; ties go to fewer failures</span>}>
      <div className="p-4 grid gap-3 sm:grid-cols-2">
        {rows.map((c) => {
          const maxMargin = Math.max(0.01, ...c.providers.map((p) => Math.abs(n(p.net_margin_rate))));
          return (
            <button
              key={c.biller_type}
              type="button"
              onClick={() => onType(c.biller_type)}
              className="text-left rounded-xl border border-outline-variant p-3 hover:border-primary hover:shadow-sm transition-all"
            >
              <p className="font-bold text-primary mb-2">{typeLabel(c.biller_type)}</p>
              <div className="space-y-2">
                {c.providers.map((p) => {
                  const best = c.best_provider === p.provider;
                  return (
                    <div key={p.provider}>
                      <div className="flex items-center justify-between text-[12px] mb-0.5">
                        <span className={`inline-flex items-center gap-1 ${best ? "font-bold text-[#2E7D32]" : "text-on-surface-variant"}`}>
                          {best && <Icon name="workspace_premium" className="text-[14px]" />}
                          {PROVIDER_LABEL[p.provider] ?? p.provider}
                        </span>
                        <span className="tabular-nums">
                          margin <b>{formatPercent(p.net_margin_rate)}</b> · fail <b className={n(p.failure_rate) >= 5 ? "text-error" : ""}>{formatPercent(p.failure_rate)}</b>
                        </span>
                      </div>
                      <div className="h-1.5 bg-surface-container rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${(Math.abs(n(p.net_margin_rate)) / maxMargin) * 100}%`, background: best ? SERIES_COLORS.green : "#94a3b8" }}
                        />
                      </div>
                      <p className="text-[10px] text-outline mt-0.5">
                        {formatCount(p.count)} bills · {formatMoney(p.total_spent)} · net {formatMoney(p.net_profit)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

/** What needs an auditor's attention in the bill payments, each with a way to act on it. */
export function billChecks(s: BillAuditSummary, act: {
  exceptions: () => void;
  transactions: (preset: { status?: string; settlement_status?: string }) => void;
  catalogueHref?: string;
}): Check[] {
  const t = s.totals;
  const checks: Check[] = [];
  const open = s.open_exceptions.reduce((sum, x) => sum + x.count, 0);
  checks.push(
    open > 0
      ? {
          key: "exceptions",
          status: "warn",
          title: `${formatCount(open)} open exception${open === 1 ? "" : "s"}`,
          detail: s.open_exceptions.map((x) => `${PROVIDER_LABEL[x.provider] ?? x.provider} ${labelize(x.type)} (${x.count})`).join(", "),
          onClick: act.exceptions,
          action: "Review",
        }
      : { key: "exceptions", status: "ok", title: "No open exceptions", detail: "Provider settlements agree with our records." },
  );
  if (t.mismatch_count > 0) {
    checks.push({
      key: "mismatch",
      status: "bad",
      title: `${formatCount(t.mismatch_count)} settlement mismatch${t.mismatch_count === 1 ? "" : "es"}`,
      detail: "The provider settled a different amount than we recorded.",
      onClick: () => act.transactions({ settlement_status: "mismatch" }),
      action: "Show",
    });
  }
  checks.push(
    t.unsettled_count > 0
      ? {
          key: "unsettled",
          status: "warn",
          title: `${formatCount(t.unsettled_count)} unsettled`,
          detail: `${formatMoney(t.unsettled_amount)} not yet in a provider settlement report.`,
          onClick: () => act.transactions({ settlement_status: "unsettled" }),
          action: "Show",
        }
      : { key: "unsettled", status: "ok", title: "All bills settled", detail: "Every completed bill is matched to a settlement." },
  );
  if (s.uncategorised_count > 0) {
    checks.push({
      key: "uncategorised",
      status: "warn",
      title: `${formatCount(s.uncategorised_count)} uncategorised`,
      detail: "Their 9PSB biller isn't in the biller catalogue yet, so they're missing from the biller-type figures.",
      href: act.catalogueHref,
      action: act.catalogueHref ? "Catalogue" : undefined,
    });
  }
  checks.push(
    t.unknown_cost_count > 0
      ? {
          key: "unknown_cost",
          status: "warn",
          title: `${formatCount(t.unknown_cost_count)} with unknown provider fee`,
          detail: "Profit is overstated for these until a fee schedule covers them.",
          href: "/finance/fee-schedules",
          action: "Fee schedules",
        }
      : { key: "unknown_cost", status: "ok", title: "All provider fees known", detail: "Every completed bill has a provider fee." },
  );
  const failure = n(t.failure_rate);
  checks.push(
    failure >= 5
      ? {
          key: "failures",
          status: "warn",
          title: `Failure rate ${formatPercent(failure)}`,
          detail: `${formatCount(t.failed_count)} failed or reversed (${formatMoney(t.failed_amount)}). Compare providers below.`,
          onClick: () => act.transactions({ status: "failed" }),
          action: "Show",
        }
      : { key: "failures", status: "ok", title: `Failure rate ${formatPercent(failure)}`, detail: `${formatCount(t.failed_count)} failed or reversed.` },
  );
  if (n(t.net_profit) < 0) checks.push({ key: "loss", status: "bad", title: "Bills lost money", detail: `Net ${formatMoney(t.net_profit)}. Check provider cost and cashback by biller type.` });
  if (t.pending_count > 0) {
    checks.push({
      key: "pending",
      status: "info",
      title: `${formatCount(t.pending_count)} pending`,
      detail: `${formatMoney(t.pending_amount)} waiting on the provider.`,
      onClick: () => act.transactions({ status: "pending" }),
      action: "Show",
    });
  }
  return checks;
}

export function BillChecks({ checks }: { checks: Check[] }) {
  return <AuditChecks title="Needs attention" checks={checks} />;
}
