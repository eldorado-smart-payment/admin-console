"use client";

import { useState } from "react";
import { Donut, KpiCard, countFormat } from "@/components/finance/charts";
import { AuditChecks } from "@/components/finance/overview";
import { PeriodNote, PeriodPicker } from "@/components/finance/Report";
import { GroupsList, ITEM_COLORS, RUN_STATUS_LABEL, RunsList, SchedulesList, bulkChecks } from "@/components/hubs/bulk";
import { Segments, StackBar, orNull403 } from "@/components/hubs/parts";
import { Alert, FilterBar, Loading, PageHeader, Panel, StatCard } from "@/components/ui/kit";
import { formatCount, formatMoney, toNumber } from "@/lib/format";
import { change, presetRange, previousRange, type Range } from "@/lib/period";
import { getBulkSummary, type BulkSummary } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

type View = "runs" | "schedules" | "groups";
const n = (v: unknown) => toNumber(v) ?? 0;
const STATUS_COLORS: Record<string, string> = { completed: "#2e7d32", partially_completed: "#c08a00", failed: "#c62828", processing: "#0284c7" };

export default function BulkTransfersHubPage() {
  const [range, setRange] = useState<Range>(() => presetRange("mtd"));
  const prevRange = previousRange(range);
  const cur = useApi(() => orNull403(() => getBulkSummary(range)), `bulk-summary:${JSON.stringify(range)}`);
  const prev = useApi(() => getBulkSummary(prevRange).catch(() => null), `bulk-summary:${JSON.stringify(prevRange)}`);
  const [view, setView] = useState<View>("runs");
  const [status, setStatus] = useState("");

  const show = (v: View) => {
    setView(v);
    document.getElementById("bulk-lists")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const showRuns = (s: string) => {
    setStatus(s);
    show("runs");
  };

  const data = cur.data;

  return (
    <>
      <PageHeader
        crumbs={["Hubs", "Bulk Transfer Hub"]}
        title="Bulk Transfer Hub"
        description="Customers' transfer groups, their scheduled payments, and the bulk runs that pay them, recipient by recipient. Read-only."
      />
      <FilterBar>
        <PeriodPicker from={range.from} to={range.to} onChange={setRange} />
      </FilterBar>

      {cur.error ? (
        <Alert tone="error">{cur.error}</Alert>
      ) : data === null && !cur.loading ? (
        <Alert tone="info">The Bulk Transfer Hub needs the <b>view bulk transfer run</b> permission. Ask a superadmin to grant it.</Alert>
      ) : !data ? (
        <Loading label="Loading bulk transfers..." />
      ) : (
        <div className={`space-y-4 sm:space-y-6 ${cur.loading ? "opacity-60" : ""}`}>
          <PeriodNote period={data.period} />
          <Kpis s={data} prev={prev.data ?? null} />
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-6">
            <div className="xl:col-span-2 space-y-4 sm:space-y-6">
              <PayoutPanel s={data} onPick={showRuns} />
              <RunsPanel s={data} active={status} onPick={showRuns} onSchedules={() => show("schedules")} />
            </div>
            <AuditChecks title="Needs attention" checks={bulkChecks(data, showRuns, () => show("schedules"))} />
          </div>
        </div>
      )}

      {data !== null && (
        <div id="bulk-lists" className="space-y-4 scroll-mt-4">
          <Segments<View>
            value={view}
            onChange={setView}
            options={[
              { value: "runs", label: "Runs" },
              { value: "schedules", label: "Scheduled payments" },
              { value: "groups", label: "Groups" },
            ]}
          />
          {view === "runs" && <RunsList range={range} status={status} onStatus={setStatus} counts={data?.runs_by_status} />}
          {view === "schedules" && <SchedulesList />}
          {view === "groups" && <GroupsList />}
        </div>
      )}
    </>
  );
}

function Kpis({ s, prev }: { s: BulkSummary; prev: BulkSummary | null }) {
  const card = (label: string, pick: (x: BulkSummary) => unknown, opts: { count?: boolean; hint?: string; upIsGood?: boolean } = {}) => {
    const v = n(pick(s));
    const p = prev ? n(pick(prev)) : null;
    return (
      <KpiCard
        label={label}
        value={v}
        previous={p}
        pct={p === null ? null : change(v, p)}
        upIsGood={opts.upIsGood ?? true}
        hint={opts.hint}
        format={opts.count ? countFormat : formatMoney}
      />
    );
  };
  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3">
      {card("Runs", (x) => x.runs.runs, { count: true, hint: "Bulk transfer runs started in the period." })}
      {card("Recipients", (x) => x.runs.recipients, { count: true, hint: "People paid or attempted, one bank transfer each." })}
      {card("Amount sent", (x) => x.items.amount_completed, { hint: "What actually reached recipients." })}
      {card("Fees", (x) => x.runs.fee_total, { hint: "Transfer fees charged to customers." })}
      {card("Stamp duty", (x) => x.runs.stamp_duty_total, { hint: "Collected for government, not earned." })}
      {card("Customers", (x) => x.runs.customers, { count: true, hint: "Customers who ran a bulk transfer." })}
    </div>
  );
}

/** How much of what was sent out reached recipients. */
function PayoutPanel({ s, onPick }: { s: BulkSummary; onPick: (status: string) => void }) {
  const attempted = n(s.runs.amount_total);
  const paid = n(s.items.amount_completed);
  const rate = attempted > 0 ? (paid / attempted) * 100 : null;
  return (
    <Panel title="Payouts">
      <div className="p-4 space-y-5">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard label="Attempted" value={formatMoney(attempted)} sub={`${formatCount(s.runs.recipients)} recipients`} />
          <StatCard label="Reached recipients" value={formatMoney(paid)} sub={rate === null ? "—" : `${rate.toFixed(1)}% of attempted`} tone={rate !== null && rate < 95 ? "warn" : "good"} />
          <StatCard label="Grand total" value={formatMoney(s.runs.grand_total)} sub="Amount + fees + VAT + stamp duty" />
          <StatCard label="VAT" value={formatMoney(s.runs.vat_total)} />
        </div>
        <div>
          <p className="text-[12px] font-bold text-primary mb-1.5">Recipients</p>
          <StackBar
            parts={[
              { key: "completed", label: "Paid", value: n(s.items.completed), color: ITEM_COLORS.completed, onClick: () => onPick("completed") },
              { key: "pending", label: "Pending", value: n(s.items.pending), color: ITEM_COLORS.pending, onClick: () => onPick("processing") },
              { key: "failed", label: "Failed", value: n(s.items.failed), color: ITEM_COLORS.failed, onClick: () => onPick("partially_completed") },
            ]}
          />
        </div>
      </div>
    </Panel>
  );
}

function RunsPanel({ s, active, onPick, onSchedules }: { s: BulkSummary; active: string; onPick: (status: string) => void; onSchedules: () => void }) {
  const slices = Object.entries(s.runs_by_status).map(([key, value]) => ({ key, label: RUN_STATUS_LABEL[key] ?? key, value: n(value), color: STATUS_COLORS[key] }));
  const manual = n(s.runs_by_trigger.manual);
  const scheduled = n(s.runs_by_trigger.scheduled);
  return (
    <Panel title="Runs by outcome" actions={<span className="text-[11px] text-outline">Click a slice to list those runs</span>}>
      <div className="p-4 grid gap-6 md:grid-cols-[1fr_16rem] items-start">
        <Donut items={slices} onPick={onPick} active={active || undefined} format={countFormat} centerLabel="Runs" />
        <div className="space-y-3">
          <p className="text-[12px] font-bold text-primary">How runs started</p>
          <StackBar
            parts={[
              { key: "manual", label: "Paid now", value: manual, color: "#1e3a8a" },
              { key: "scheduled", label: "Scheduled", value: scheduled, color: "#0284c7" },
            ]}
          />
          <dl className="grid grid-cols-3 gap-2 pt-2 text-[12px]">
            <div><dt className="text-outline">Groups</dt><dd className="font-bold tabular-nums">{formatCount(s.groups.total)}</dd></div>
            <div><dt className="text-outline">With a schedule</dt><dd className="font-bold tabular-nums">{formatCount(s.groups.with_active_schedule)}</dd></div>
            <div><dt className="text-outline">Owners</dt><dd className="font-bold tabular-nums">{formatCount(s.groups.owners)}</dd></div>
          </dl>
          {s.schedules && (
            <button type="button" onClick={onSchedules} className="w-full text-left rounded-lg border border-outline-variant p-2.5 hover:bg-surface-container-low">
              <p className="text-[12px] font-bold text-primary">{formatCount(s.schedules.active)} active scheduled payments</p>
              <p className="text-[11px] text-on-surface-variant">
                {formatCount(s.schedules.recurring)} recurring · {formatCount(s.schedules.one_time)} one-time ·{" "}
                <b className={n(s.schedules.due_next_24h) > 0 ? "text-primary" : ""}>{formatCount(s.schedules.due_next_24h)} due in 24 h</b>
              </p>
            </button>
          )}
          <p className="text-[11px] text-outline">Group and schedule counts are as they are now, whatever the dates.</p>
        </div>
      </div>
    </Panel>
  );
}
