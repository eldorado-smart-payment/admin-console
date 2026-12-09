"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { LastPayment, RecipientList, ScheduleStatus, bulkScheduleText, groupHref, runColumns, runHref } from "@/components/hubs/bulk";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, DetailGrid, Loading, PageHeader, Panel, StatCard, btnSecondary } from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney } from "@/lib/format";
import { getBulkSchedule } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

const END_LABEL: Record<string, string> = { until_cancelled: "Until cancelled", on_date: "On a date", after_count: "After a number of payments" };

export default function BulkSchedulePage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const { data: s, loading, error } = useApi(() => getBulkSchedule(id), `bulk-schedule:${id}`);

  if (loading && !s) return <Loading label="Loading scheduled payment..." />;
  if (error && !s) return <Alert tone="error">{error}</Alert>;
  if (!s) return null;

  const inactive = s.recipients.filter((r) => !r.is_active).length;
  const failed = s.runs.filter((r) => r.status === "failed" || r.status === "partially_completed").length;
  const remaining = s.end_type === "after_count" && s.max_occurrences ? Math.max(0, s.max_occurrences - s.occurrences_run) : null;

  return (
    <>
      <PageHeader
        crumbs={["Hubs", "Bulk Transfer Hub", "Scheduled payments", `#${s.id}`]}
        title={<span className="flex flex-wrap items-center gap-2">{bulkScheduleText(s)} <ScheduleStatus status={s.status} /></span>}
        description={`${s.group_name} · ${s.user_name || s.user_email} · created ${formatDateTime(s.created_at)}`}
        actions={
          <button className={btnSecondary} onClick={() => router.back()}>
            <Icon name="arrow_back" className="text-[16px]" /> Back
          </button>
        }
      />

      {s.status === "active" && s.last_run_status === "failed" && (
        <Alert tone="warning">
          The last payment failed{s.last_run_failure_reason ? `: ${s.last_run_failure_reason}` : "."} There&apos;s no retry;
          {s.schedule_type === "recurring" ? " the schedule moves on to its next date." : " this one-time payment won't run again."}
        </Alert>
      )}
      {inactive > 0 && (
        <Alert tone="info">{formatCount(inactive)} recipient{inactive === 1 ? " is" : "s are"} inactive in the group and will be skipped; they aren&apos;t counted in the amount.</Alert>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Each payment" value={formatMoney(s.amount_total)} sub={`${formatCount(s.recipient_count)} active recipients, before charges`} />
        <StatCard
          label="Next payment"
          value={<span className="text-body-lg">{s.status === "active" && s.next_run_at ? formatDateTime(s.next_run_at) : "—"}</span>}
          sub={remaining !== null ? `${formatCount(remaining)} left` : undefined}
        />
        <StatCard label="Payments made" value={formatCount(s.occurrences_run)} sub={s.max_occurrences ? `of ${formatCount(s.max_occurrences)}` : undefined} />
        <StatCard label="Didn't pay everyone" value={formatCount(failed)} sub={`of the last ${formatCount(s.runs.length)} runs`} tone={failed > 0 ? "warn" : undefined} />
      </div>

      <Panel title="Schedule">
        <DetailGrid
          items={[
            { label: "Customer", value: <Link className="text-secondary font-bold hover:underline" href={`/users/${s.user_id}`}>{s.user_name || s.user_email}</Link> },
            { label: "Group", value: <Link className="text-secondary font-bold hover:underline" href={groupHref(s.group_id)}>{s.group_name}</Link> },
            { label: "Type", value: s.schedule_type === "one_time" ? "One-time" : `Recurring, ${s.frequency || "—"}` },
            { label: "Starts", value: formatDateTime(s.start_at) },
            { label: "Ends", value: s.schedule_type === "one_time" ? "After one payment" : `${END_LABEL[s.end_type ?? ""] ?? "—"}${s.end_type === "on_date" && s.end_date ? `: ${s.end_date}` : ""}${s.end_type === "after_count" && s.max_occurrences ? `: ${formatCount(s.max_occurrences)}` : ""}` },
            { label: "Narration", value: s.narration || "—" },
            { label: "Last payment", value: <LastPayment s={s} /> },
            { label: "Cancelled", value: s.cancelled_at ? formatDateTime(s.cancelled_at) : "—" },
          ]}
        />
      </Panel>

      <Panel title={`Recipients (${formatCount(s.recipients.length)})`}>
        <div className="p-4">
          {s.recipients.length ? <RecipientList recipients={s.recipients} /> : <p className="text-center text-body-sm text-on-surface-variant">No recipients.</p>}
        </div>
      </Panel>

      <Panel title="Runs" actions={<span className="text-[11px] text-outline">Latest 50</span>}>
        <DataTable columns={runColumns({ withCustomer: false })} rows={s.runs} rowKey={(r) => r.id} empty="No payment has come due yet." onRowClick={(r) => router.push(runHref(r.id))} />
      </Panel>
    </>
  );
}
