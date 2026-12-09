"use client";

/** Bulk Transfer Hub pieces (contract §21): run, group and schedule lists, schedule wording, progress and checks. */
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Check } from "@/components/finance/overview";
import { Chips } from "@/components/hubs/parts";
import {
  DataTable, ExportButtons, FilterBar, Pager, Panel, SearchField, SelectField, Tag, type Column,
} from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney, toNumber } from "@/lib/format";
import type { Range } from "@/lib/period";
import {
  BULK_GROUPS_PATH, BULK_RUNS_PATH, BULK_SCHEDULES_PATH, exportFile, listBulkGroups, listBulkRuns, listBulkSchedules,
  type BulkGroup, type BulkRun, type BulkSchedule, type BulkScheduleRecipient, type BulkSummary,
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

export const scheduleHref = (id: number | string) => `/hubs/bulk-transfers/schedules/${id}`;

const SCHEDULE_TONE = { active: "green", completed: "blue", cancelled: "grey" } as const;
export function ScheduleStatus({ status }: { status: string }) {
  return <Tag tone={SCHEDULE_TONE[status as keyof typeof SCHEDULE_TONE] ?? "grey"}>{status.charAt(0).toUpperCase() + status.slice(1)}</Tag>;
}

/** One scheduled payment in words, e.g. "Monthly, 2 of 6 payments" or "Once on 31 Jan 2027, 09:00". */
export function bulkScheduleText(s: Pick<BulkSchedule, "schedule_type" | "frequency" | "start_at" | "end_type" | "end_date" | "max_occurrences" | "occurrences_run">): string {
  if (s.schedule_type === "one_time") return `Once on ${formatDateTime(s.start_at)}`;
  const freq = s.frequency ? s.frequency.charAt(0).toUpperCase() + s.frequency.slice(1) : "Recurring";
  if (s.end_type === "on_date" && s.end_date) return `${freq}, until ${s.end_date}`;
  if (s.end_type === "after_count" && s.max_occurrences) return `${freq}, ${formatCount(s.occurrences_run)} of ${formatCount(s.max_occurrences)} payments`;
  return `${freq}, until cancelled`;
}

/** A group's scheduled payments at a glance, e.g. "2 active schedules". */
export function groupScheduleSummary(g: Pick<BulkGroup, "active_schedules">): { text: string; on: boolean } {
  const n = num(g.active_schedules);
  return { text: n === 0 ? "No active schedules" : `${formatCount(n)} active schedule${n === 1 ? "" : "s"}`, on: n > 0 };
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
          <p className="text-[11px] text-outline">Run #{r.id}{r.schedule_id ? ` · schedule #${r.schedule_id}` : ""}</p>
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
    key: "active_schedules",
    header: "Scheduled payments",
    className: "whitespace-nowrap",
    render: (g) => {
      const sum = groupScheduleSummary(g);
      return <span className={`text-[12px] ${sum.on ? "font-bold text-primary" : "text-outline"}`}>{sum.text}</span>;
    },
    sortValue: (g) => num(g.active_schedules),
  },
  { key: "next_run_at", header: "Next payment", className: "whitespace-nowrap", render: (g) => (g.next_run_at ? formatDateTime(g.next_run_at) : <span className="text-outline">—</span>), sortValue: (g) => g.next_run_at ?? "" },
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

/** How the last payment of a schedule went: a link to the run and, if it failed, why. */
export function LastPayment({ s }: { s: Pick<BulkSchedule, "last_run_id" | "last_run_status" | "last_run_failure_reason"> }) {
  if (s.last_run_id === null || !s.last_run_status) return <span className="text-[11px] text-outline">Not due yet</span>;
  return (
    <div className="min-w-0">
      <Link href={runHref(s.last_run_id)} onClick={(e) => e.stopPropagation()} className="hover:underline">
        <RunStatus status={s.last_run_status} />
      </Link>
      {s.last_run_failure_reason && <p className="text-[11px] text-error max-w-72 truncate" title={s.last_run_failure_reason}>{s.last_run_failure_reason}</p>}
    </div>
  );
}

/** A scheduled payment's recipients and their amounts; inactive ones are skipped when it pays. */
export function RecipientList({ recipients }: { recipients: BulkScheduleRecipient[] }) {
  return (
    <ul className="rounded-lg border border-outline-variant divide-y divide-outline-variant text-[12px]">
      {recipients.map((r) => (
        <li key={r.member_id} className={`px-3 py-2 flex flex-wrap items-center gap-x-3 ${r.is_active ? "" : "opacity-50"}`}>
          <span className="font-bold text-primary">{r.account_name}</span>
          {r.alias && <span className="text-outline">“{r.alias}”</span>}
          <span className="font-mono">{r.account_number}</span>
          <span className="text-outline">{r.bank_name}</span>
          {!r.is_active && <Tag tone="grey">Skipped while inactive</Tag>}
          <span className="ml-auto tabular-nums font-bold">{formatMoney(r.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

export function scheduleColumns({ withOwner = true }: { withOwner?: boolean } = {}): Column<BulkSchedule>[] {
  const cols: Column<BulkSchedule>[] = [
    {
      key: "schedule",
      header: "Schedule",
      render: (x) => (
        <div className="min-w-0">
          <p className="font-bold text-primary whitespace-nowrap">{bulkScheduleText(x)}</p>
          <p className="text-[11px] text-outline">#{x.id}{x.narration ? ` · “${x.narration}”` : ""}</p>
        </div>
      ),
    },
    { key: "status", header: "Status", render: (x) => <ScheduleStatus status={x.status} />, sortValue: (x) => x.status },
  ];
  if (withOwner) {
    cols.push({
      key: "group_name",
      header: "Group · owner",
      render: (x) => (
        <div className="min-w-0">
          <p className="truncate">{x.group_name}</p>
          <p className="text-[11px] text-outline truncate">{x.user_name || x.user_email}</p>
        </div>
      ),
    });
  }
  cols.push(
    { key: "recipient_count", header: "Recipients", align: "right", className: "tabular-nums", render: (x) => formatCount(x.recipient_count), sortValue: (x) => num(x.recipient_count) },
    { key: "amount_total", header: "Each payment", align: "right", className: "tabular-nums whitespace-nowrap font-bold", render: (x) => formatMoney(x.amount_total), sortValue: (x) => num(x.amount_total) },
    {
      key: "next_run_at",
      header: "Next payment",
      className: "whitespace-nowrap",
      render: (x) => (x.status === "active" && x.next_run_at ? formatDateTime(x.next_run_at) : <span className="text-outline">—</span>),
      sortValue: (x) => x.next_run_at ?? "",
    },
    { key: "last_run_status", header: "Last payment", render: (x) => <LastPayment s={x} />, sortValue: (x) => x.last_run_status ?? "" },
  );
  return cols;
}

export function SchedulesList() {
  const router = useRouter();
  const { filters, set, reset, page, setPage } = useFilters({ status: "active", type: "", user_email: "" });
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error } = useApi(() => listBulkSchedules(query), `bulk-schedules:${JSON.stringify(query)}`);
  return (
    <>
      <FilterBar onReset={reset}>
        <Chips
          label="Status"
          value={filters.status}
          onChange={(v) => set("status", v)}
          options={[
            { value: "", label: "All" },
            { value: "active", label: "Active" },
            { value: "completed", label: "Completed" },
            { value: "cancelled", label: "Cancelled" },
          ]}
        />
        <SelectField
          label="Type"
          value={filters.type}
          onChange={(v) => set("type", v)}
          options={[{ value: "one_time", label: "One-time" }, { value: "recurring", label: "Recurring" }]}
          className="w-36"
        />
        <SearchField label="Customer email" value={filters.user_email} onChange={(v) => set("user_email", v)} placeholder="Contains…" className="w-56" />
        <div className="ml-auto">
          <ExportButtons onExport={(fmt) => exportFile(BULK_SCHEDULES_PATH, filters, fmt, "bulk-transfer-schedules")} />
        </div>
      </FilterBar>
      <Panel
        title={data ? `${formatCount(data.count)} scheduled payment${data.count === 1 ? "" : "s"}` : "Scheduled payments"}
        actions={<span className="text-[11px] text-outline">Soonest first · amounts count active recipients, before charges</span>}
      >
        <DataTable columns={scheduleColumns()} rows={data?.data ?? []} rowKey={(x) => x.id} loading={loading} error={error} empty="No scheduled payments match." onRowClick={(x) => router.push(scheduleHref(x.id))} />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}

/** What an auditor should look at first in a period of bulk transfers. */
export function bulkChecks(s: BulkSummary, show: (status: string) => void, showSchedules?: () => void): Check[] {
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

  const sch = s.schedules;
  const active = sch ? num(sch.active) : num(s.groups.with_active_schedule);
  checks.push({
    key: "scheduled",
    status: "info",
    title: `${formatCount(active)} scheduled payment${active === 1 ? "" : "s"} active`,
    detail: sch
      ? `${formatCount(sch.recurring)} recurring, ${formatCount(sch.one_time)} one-time, ${formatCount(sch.due_next_24h)} due in the next 24 hours, across ${formatCount(s.groups.with_active_schedule)} groups. These pay out automatically; one the balance can't cover fails with no retry.`
      : `Across ${formatCount(s.groups.with_active_schedule)} of ${formatCount(s.groups.total)} groups. These pay out automatically.`,
    ...(showSchedules ? { onClick: showSchedules, action: "Scheduled payments" } : {}),
  });
  return checks;
}
