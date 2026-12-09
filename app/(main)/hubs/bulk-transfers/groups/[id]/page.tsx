"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { LastPayment, RecipientList, ScheduleStatus, bulkScheduleText, runColumns, runHref, scheduleHref } from "@/components/hubs/bulk";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, DetailGrid, Loading, PageHeader, Panel, StatCard, Tag, btnSecondary, type Column } from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney } from "@/lib/format";
import { getBulkGroup, type BulkGroupMember, type BulkScheduleWithRecipients } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

const memberColumns: Column<BulkGroupMember>[] = [
  {
    key: "account_name",
    header: "Recipient",
    render: (m) => <div className="min-w-0"><p className="font-bold text-primary truncate">{m.account_name || "—"}</p><p className="text-[11px] text-outline truncate">{m.alias ? `“${m.alias}”` : ""}</p></div>,
    sortValue: (m) => m.account_name,
  },
  { key: "account_number", header: "Bank account", render: (m) => <div><p className="font-mono text-[12px]">{m.account_number}</p><p className="text-[11px] text-outline">{m.bank_name}{m.bank_code ? ` · ${m.bank_code}` : ""}</p></div> },
  { key: "is_active", header: "Active", render: (m) => <Tag tone={m.is_active ? "green" : "grey"}>{m.is_active ? "Active" : "Removed"}</Tag> },
  {
    key: "verified_at",
    header: "Account verified",
    className: "whitespace-nowrap",
    render: (m) => (m.verified_at ? formatDateTime(m.verified_at) : <span className="text-[#B26A00] font-bold">Not verified</span>),
  },
  { key: "created_at", header: "Added", className: "whitespace-nowrap", render: (m) => formatDateTime(m.created_at), sortValue: (m) => m.created_at },
];

export default function BulkGroupPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const { data: g, loading, error } = useApi(() => getBulkGroup(id), `bulk-group:${id}`);

  if (loading && !g) return <Loading label="Loading group..." />;
  if (error && !g) return <Alert tone="error">{error}</Alert>;
  if (!g) return null;

  const unverified = g.members.filter((m) => m.is_active && !m.verified_at).length;
  // A group can have several scheduled payments; members have no amount, each schedule sets its own.
  const schedules = g.schedules ?? [];
  const active = schedules.filter((x) => x.status === "active");
  const failedSchedules = active.filter((x) => x.last_run_status === "failed").length;
  const failedRecently = g.recent_runs.filter((r) => r.status === "failed" || r.status === "partially_completed").length;

  return (
    <>
      <PageHeader
        crumbs={["Hubs", "Bulk Transfer Hub", "Groups", g.name]}
        title={g.name}
        description={`Owned by ${g.user_name || g.user_email} · created ${formatDateTime(g.created_at)}`}
        actions={
          <button className={btnSecondary} onClick={() => router.back()}>
            <Icon name="arrow_back" className="text-[16px]" /> Back
          </button>
        }
      />

      {unverified > 0 && <Alert tone="warning">{formatCount(unverified)} active recipient{unverified === 1 ? " hasn't" : "s haven't"} had their account verified.</Alert>}
      {failedRecently > 0 && <Alert tone="warning">{formatCount(failedRecently)} of the last {formatCount(g.recent_runs.length)} runs didn&apos;t pay everyone.</Alert>}

      {failedSchedules > 0 && <Alert tone="warning">{formatCount(failedSchedules)} active scheduled payment{failedSchedules === 1 ? "'s" : "s'"} last payment failed. A recurring schedule moves on to its next date; there&apos;s no retry.</Alert>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Recipients" value={formatCount(g.active_members)} sub="Active. Each scheduled payment sets its own amounts" />
        <StatCard label="Active schedules" value={formatCount(g.active_schedules)} sub={schedules.length ? `${formatCount(schedules.length)} in total` : undefined} tone={g.active_schedules > 0 ? "good" : undefined} />
        <StatCard label="Next payment" value={<span className="text-body-lg">{g.next_run_at ? formatDateTime(g.next_run_at) : "—"}</span>} />
        <StatCard label="Runs so far" value={formatCount(g.run_count)} sub={g.last_run_at ? `Last ${formatDateTime(g.last_run_at)}` : "Never run"} />
      </div>

      <Panel title="Group">
        <DetailGrid
          items={[
            { label: "Owner", value: <Link className="text-secondary font-bold hover:underline" href={`/users/${g.user_id}`}>{g.user_name || g.user_email}</Link> },
            { label: "Email", value: g.user_email },
            { label: "Narration", value: g.narration || "—" },
          ]}
        />
      </Panel>

      <Panel title={`Scheduled payments (${formatCount(schedules.length)})`} actions={<span className="text-[11px] text-outline">Each has its own recipients and amounts</span>}>
        {schedules.length === 0 ? (
          <p className="p-6 text-center text-body-sm text-on-surface-variant">No scheduled payments.</p>
        ) : (
          <ul className="divide-y divide-outline-variant">{schedules.map((x) => <ScheduleRow key={x.id} s={x} />)}</ul>
        )}
      </Panel>

      <Panel title={`Recipients (${formatCount(g.members.length)})`}>
        <DataTable columns={memberColumns} rows={g.members} rowKey={(m) => m.id} empty="No recipients." />
      </Panel>

      <Panel title="Recent runs" actions={<span className="text-[11px] text-outline">Latest 20</span>}>
        <DataTable columns={runColumns({ withCustomer: false })} rows={g.recent_runs} rowKey={(r) => r.id} empty="This group hasn't run yet." onRowClick={(r) => router.push(runHref(r.id))} />
      </Panel>
    </>
  );
}

/** One scheduled payment: when, how often, who and how much, and how its last payment went. */
function ScheduleRow({ s }: { s: BulkScheduleWithRecipients }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="px-4 py-3 space-y-2">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-body-sm font-bold text-primary flex flex-wrap items-center gap-2">
            <Link href={scheduleHref(s.id)} className="hover:underline">{bulkScheduleText(s)}</Link> <ScheduleStatus status={s.status} />
            <span className="text-[11px] font-normal text-outline">#{s.id}</span>
          </p>
          <p className="text-[12px] text-on-surface-variant">
            {formatCount(s.recipient_count)} recipient{s.recipient_count === 1 ? "" : "s"} · <b className="tabular-nums">{formatMoney(s.amount_total)}</b> each payment before charges
            {s.status === "active" && s.next_run_at ? <> · next <b>{formatDateTime(s.next_run_at)}</b></> : null}
            {s.narration ? ` · “${s.narration}”` : ""}
          </p>
          <p className="text-[11px] text-outline">
            Created {formatDateTime(s.created_at)}{s.cancelled_at ? ` · cancelled ${formatDateTime(s.cancelled_at)}` : ""}
          </p>
        </div>
        <div className="text-right text-[12px] min-w-40">
          <p className="text-outline">Last payment</p>
          <LastPayment s={s} />
        </div>
      </div>
      <button type="button" onClick={() => setOpen((o) => !o)} className="text-[12px] font-bold text-secondary hover:underline">
        {open ? "Hide recipients" : "Show recipients and amounts"}
      </button>
      {open && <RecipientList recipients={s.recipients} />}
    </li>
  );
}
