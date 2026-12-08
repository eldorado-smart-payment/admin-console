"use client";

/** Bulk Transfer Hub pieces (contract §21): run and group lists, schedule wording, progress and checks. */
import { useRouter } from "next/navigation";
import type { Check } from "@/components/finance/overview";
import { Chips } from "@/components/hubs/parts";
import {
  DataTable, ExportButtons, FilterBar, Pager, Panel, SearchField, SelectField, Tag, type Column,
} from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney, toNumber } from "@/lib/format";
import type { Range } from "@/lib/period";
import {
  BULK_GROUPS_PATH, BULK_RUNS_PATH, exportFile, listBulkGroups, listBulkRuns,
  type BulkGroup, type BulkRun, type BulkSchedule, type BulkSummary,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const num = (v: unknown) => toNumber(v) ?? 0;

export const RUN_STATUS_LABEL: Record<string, string> = {
  processing: "Processing",
  completed: "Completed",
  partially_completed: "Partly paid",
  failed: "Failed",
};

export const ITEM_COLORS = { completed: "#2e7d32", pending: "#c08a00", failed: "#c62828", reversed: "#7c3aed" };

export const runHref = (id: number | string) => `/hubs/bulk-transfers/runs/${id}`;
export const groupHref = (id: number | string) => `/hubs/bulk-transfers/groups/${id}`;

/** "Monthly, until cancelled", "Once", "Weekly, 4 of 12 runs", or "No schedule". */
export function scheduleText(g: Pick<BulkGroup, "schedule_type" | "frequency" | "schedule_end_type" | "schedule_end_date" | "schedule_max_occurrences" | "occurrences_run">): string {
  if (g.schedule_end_type === undefined && g.schedule_type === undefined) return "No schedule";
  if (!g.schedule_type) return "No schedule";
  if (g.schedule_type === "one_time") return "Once";
  const freq = g.frequency ? g.frequency.charAt(0).toUpperCase() + g.frequency.slice(1) : "Recurring";
  if (g.schedule_end_type === "on_date" && g.schedule_end_date) return `${freq}, until ${formatDateTime(g.schedule_end_date).split(",")[0]}`;
  if (g.schedule_end_type === "after_count" && g.schedule_max_occurrences) return `${freq}, ${formatCount(g.occurrences_run ?? 0)} of ${formatCount(g.schedule_max_occurrences)} runs`;
  return `${freq}, until cancelled`;
}

/** One scheduled payment in words, e.g. "Monthly, 2 of 6 payments" or "Once on 31 Jan 2027, 09:00". */
export function bulkScheduleText(s: BulkSchedule): string {
  if (s.type === "one_time") return `Once on ${formatDateTime(s.start_at)}`;
  const freq = s.frequency ? s.frequency.charAt(0).toUpperCase() + s.frequency.slice(1) : "Recurring";
  if (s.end_type === "on_date" && s.end_date) return `${freq}, until ${s.end_date}`;
  if (s.end_type === "after_count" && s.max_occurrences) return `${freq}, ${formatCount(s.occurrences_run)} of ${formatCount(s.max_occurrences)} payments`;
  return `${freq}, until cancelled`;
}

/** A group's schedules at a glance: the new count of active scheduled payments, or the older single schedule. */
export function groupScheduleSummary(g: BulkGroup): { text: string; on: boolean | null } {
  if (g.active_schedules !== undefined) {
    const n = num(g.active_schedules);
    return { text: n === 0 ? "No active schedules" : `${formatCount(n)} active schedule${n === 1 ? "" : "s"}`, on: n > 0 };
  }
  return { text: scheduleText(g), on: g.schedule_type ? !!g.schedule_active : null };
}

/** Recipients paid / still going / failed in one run, as a thin bar with the counts. */
export function RunProgress({ run, compact }: { run: Pick<BulkRun, "items_completed" | "items_pending" | "items_failed" | "member_count">; compact?: boolean }) {
  const total = Math.max(1, num(run.items_completed) + num(run.items_pending) + num(run.items_failed));
  const seg = (v: number, color: string, label: string) =>
    v > 0 ? <span key={label} className="h-full" style={{ width: `${(v / total) * 100}%`, background: color }} title={`${label}: ${formatCount(v)}`} /> : null;
  return (
    <div className={compact ? "min-w-28" : ""}>
      <div className="flex h-1.5 rounded-full overflow-hidden bg-surface-container">
        {seg(num(run.items_completed), ITEM_COLORS.completed, "Paid")}
        {seg(num(run.items_pending), ITEM_COLORS.pending, "Pending")}
        {seg(num(run.items_failed), ITEM_COLORS.failed, "Failed")}
      </div>
      <p className="text-[11px] text-outline tabular-nums mt-0.5 whitespace-nowrap">
        {formatCount(run.items_completed)}/{formatCount(run.member_count)} paid
        {num(run.items_failed) > 0 && <b className="text-[#C62828]"> · {formatCount(run.items_failed)} failed</b>}
        {num(run.items_pending) > 0 && <span className="text-[#B26A00]"> · {formatCount(run.items_pending)} pending</span>}
      </p>
    </div>
  );
}

export function RunStatus({ status }: { status: string }) {
  return <Tag value={status}>{RUN_STATUS_LABEL[status] ?? status}</Tag>;
}

export function runColumns({ withCustomer = true }: { withCustomer?: boolean } = {}): Column<BulkRun>[] {
  const cols: Column<BulkRun>[] = [
    { key: "created_at", header: "Started", className: "whitespace-nowrap", render: (r) => formatDateTime(r.created_at), sortValue: (r) => r.created_at },
    {
      key: "group_name",
      header: "Group",
      render: (r) => (
        <div className="min-w-0">
          <p className="font-bold text-primary truncate">{r.group_name || "—"}</p>
          <p className="text-[11px] text-outline">Run #{r.id}{r.schedule ? ` · schedule #${r.schedule}` : ""}</p>
        </div>
      ),
    },
  ];
  if (withCustomer) {
    cols.push({
      key: "user_email",
      header: "Customer",
      render: (r) => <div className="min-w-0"><p className="truncate">{r.user_name || r.user_email}</p><p className="text-[11px] text-outline truncate">{r.user_email}</p></div>,
    });
  }
  cols.push(
    { key: "trigger", header: "Trigger", render: (r) => <Tag value={r.trigger} tone={r.trigger === "scheduled" ? "blue" : "grey"} /> },
    { key: "status", header: "Status", render: (r) => <RunStatus status={r.status} /> },
    { key: "progress", header: "Recipients", render: (r) => <RunProgress run={r} compact />, sortValue: (r) => num(r.items_failed) },
    { key: "amount_total", header: "Amount", align: "right", className: "tabular-nums whitespace-nowrap", render: (r) => formatMoney(r.amount_total), sortValue: (r) => num(r.amount_total) },
    {
      key: "amount_failed",
      header: "Not paid",
      align: "right",
      className: "tabular-nums whitespace-nowrap",
      render: (r) => (num(r.amount_failed) > 0 ? <b className="text-[#C62828]">{formatMoney(r.amount_failed)}</b> : <span className="text-outline">—</span>),
      sortValue: (r) => num(r.amount_failed),
    },
    { key: "fee_total", header: "Fees", align: "right", className: "tabular-nums whitespace-nowrap", render: (r) => formatMoney(r.fee_total), sortValue: (r) => num(r.fee_total) },
    { key: "grand_total", header: "Grand total", align: "right", className: "tabular-nums whitespace-nowrap font-bold", render: (r) => formatMoney(r.grand_total), sortValue: (r) => num(r.grand_total) },
  );
  return cols;
}

export const STATUS_CHIPS = [
  { value: "", label: "All" },
  { value: "completed", label: RUN_STATUS_LABEL.completed },
  { value: "partially_completed", label: RUN_STATUS_LABEL.partially_completed },
  { value: "failed", label: RUN_STATUS_LABEL.failed },
  { value: "processing", label: RUN_STATUS_LABEL.processing },
];

export function RunsList({ range, status, onStatus, counts }: {
  range: Range;
  status: string;
  onStatus: (v: string) => void;
  counts?: BulkSummary["runs_by_status"];
}) {
  const router = useRouter();
  const { filters, set, reset, page, setPage } = useFilters({ trigger: "", user_email: "" });
  const base = { ...range, ...filters, status };
  const query = { ...base, page, page_size: 25 };
  const { data, loading, error } = useApi(() => listBulkRuns(query), `bulk-runs:${JSON.stringify(query)}`);
  return (
    <>
      <FilterBar
        onReset={() => {
          reset();
          onStatus("");
        }}
      >
        <Chips
          label="Status"
          value={status}
          onChange={(v) => {
            onStatus(v);
            setPage(1);
          }}
          options={STATUS_CHIPS.map((c) => ({ ...c, count: c.value && counts ? num(counts[c.value as keyof typeof counts]) : undefined }))}
        />
        <SelectField label="Trigger" value={filters.trigger} onChange={(v) => set("trigger", v)} options={["manual", "scheduled"]} className="w-36" />
        <SearchField label="Customer email" value={filters.user_email} onChange={(v) => set("user_email", v)} placeholder="Contains…" className="w-56" />
        <div className="ml-auto">
          <ExportButtons onExport={(fmt) => exportFile(BULK_RUNS_PATH, base, fmt, "bulk-transfer-runs")} />
        </div>
      </FilterBar>
      <Panel
        title={data ? `${formatCount(data.count)} run${data.count === 1 ? "" : "s"}` : "Runs"}
        actions={<span className="text-[11px] text-outline">Click a run to see every recipient and transfer</span>}
      >
        <DataTable columns={runColumns()} rows={data?.data ?? []} rowKey={(r) => r.id} loading={loading} error={error} empty="No runs match." onRowClick={(r) => router.push(runHref(r.id))} />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}

const groupColumns: Column<BulkGroup>[] = [
  {
    key: "name",
    header: "Group",
    render: (g) => <div className="min-w-0"><p className="font-bold text-primary truncate">{g.name}</p><p className="text-[11px] text-outline">Created {formatDateTime(g.created_at)}</p></div>,
    sortValue: (g) => g.name.toLowerCase(),
  },
  {
    key: "user_email",
    header: "Owner",
    render: (g) => <div className="min-w-0"><p className="truncate">{g.user_name || g.user_email}</p><p className="text-[11px] text-outline truncate">{g.user_email}</p></div>,
  },
  { key: "active_members", header: "Recipients", align: "right", className: "tabular-nums", render: (g) => formatCount(g.active_members), sortValue: (g) => num(g.active_members) },
  {
    key: "members_amount",
    header: "Per run",
    align: "right",
    className: "tabular-nums whitespace-nowrap font-bold",
    // Amounts are now chosen per payment, so newer groups have none saved.
    render: (g) => (g.members_amount == null ? <span className="text-outline font-normal text-[11px]">Set per payment</span> : formatMoney(g.members_amount)),
    sortValue: (g) => num(g.members_amount),
  },
  {
    key: "schedule",
    header: "Schedule",
    render: (g) => (
      <div className="flex items-center gap-2 whitespace-nowrap">
        {(() => {
          const sum = groupScheduleSummary(g);
          return (
            <>
              {sum.on !== null && g.active_schedules === undefined && <Tag tone={sum.on ? "green" : "grey"}>{sum.on ? "On" : "Off"}</Tag>}
              <span className={`text-[12px] ${sum.on ? "font-bold text-primary" : ""}`}>{sum.text}</span>
            </>
          );
        })()}
      </div>
    ),
  },
  { key: "next_run_at", header: "Next run", className: "whitespace-nowrap", render: (g) => (g.schedule_active && g.next_run_at ? formatDateTime(g.next_run_at) : <span className="text-outline">—</span>), sortValue: (g) => g.next_run_at ?? "" },
  { key: "run_count", header: "Runs", align: "right", className: "tabular-nums", render: (g) => formatCount(g.run_count), sortValue: (g) => num(g.run_count) },
  { key: "last_run_at", header: "Last run", className: "whitespace-nowrap", render: (g) => (g.last_run_at ? formatDateTime(g.last_run_at) : <span className="text-outline">Never</span>), sortValue: (g) => g.last_run_at ?? "" },
];

export function GroupsList() {
  const router = useRouter();
  const { filters, set, reset, page, setPage } = useFilters({ scheduled: "", search: "", user_email: "" });
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error } = useApi(() => listBulkGroups(query), `bulk-groups:${JSON.stringify(query)}`);
  return (
    <>
      <FilterBar onReset={reset}>
        <Chips
          label="Schedule"
          value={filters.scheduled}
          onChange={(v) => set("scheduled", v)}
          options={[
            { value: "", label: "All groups" },
            { value: "true", label: "With active schedules" },
            { value: "false", label: "No active schedule" },
          ]}
        />
        <SearchField label="Group name" value={filters.search} onChange={(v) => set("search", v)} placeholder="Contains…" className="w-48" />
        <SearchField label="Owner email" value={filters.user_email} onChange={(v) => set("user_email", v)} placeholder="Contains…" className="w-56" />
        <div className="ml-auto">
          <ExportButtons onExport={(fmt) => exportFile(BULK_GROUPS_PATH, filters, fmt, "bulk-transfer-groups")} />
        </div>
      </FilterBar>
      <Panel
        title={data ? `${formatCount(data.count)} group${data.count === 1 ? "" : "s"}` : "Groups"}
        actions={<span className="text-[11px] text-outline">As they are now, whatever the dates</span>}
      >
        <DataTable columns={groupColumns} rows={data?.data ?? []} rowKey={(g) => g.id} loading={loading} error={error} empty="No groups match." onRowClick={(g) => router.push(groupHref(g.id))} />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}

/** What an auditor should look at first in a period of bulk transfers. */
export function bulkChecks(s: BulkSummary, show: (status: string) => void): Check[] {
  const checks: Check[] = [];
  const failedItems = num(s.items.failed);
  const recipients = failedItems + num(s.items.completed) + num(s.items.pending);
  const failRate = recipients > 0 ? (failedItems / recipients) * 100 : 0;
  checks.push(
    failedItems > 0
      ? {
          key: "failed_items",
          status: failRate > 5 ? "bad" : "warn",
          title: `${formatCount(failedItems)} recipient${failedItems === 1 ? "" : "s"} not paid`,
          detail: `${failRate.toFixed(1)}% of recipients. Each failed transfer should have been refunded to the customer. Check the runs.`,
          onClick: () => show("partially_completed"),
          action: "Partly paid runs",
        }
      : { key: "failed_items", status: "ok", title: "Every recipient was paid", detail: "No failed transfers in this period." },
  );

  const failedRuns = num(s.runs_by_status.failed);
  if (failedRuns > 0) checks.push({ key: "failed_runs", status: "bad", title: `${formatCount(failedRuns)} run${failedRuns === 1 ? "" : "s"} paid nobody`, detail: "See the failure reason on each run.", onClick: () => show("failed"), action: "Failed runs" });

  const processing = num(s.runs_by_status.processing);
  const pending = num(s.items.pending);
  if (processing > 0 || pending > 0)
    checks.push({ key: "processing", status: "info", title: `${formatCount(processing)} run${processing === 1 ? "" : "s"} still processing`, detail: `${formatCount(pending)} transfer${pending === 1 ? "" : "s"} still going. If this persists past a day, check them with 9PSB.`, onClick: () => show("processing"), action: "Processing" });

  checks.push({
    key: "scheduled",
    status: "info",
    title: `${formatCount(s.groups.scheduled_active)} scheduled group${num(s.groups.scheduled_active) === 1 ? "" : "s"} active`,
    detail: `Out of ${formatCount(s.groups.total)} groups owned by ${formatCount(s.groups.owners)} customers. These pay out automatically.`,
  });
  return checks;
}
