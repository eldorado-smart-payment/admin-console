"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { runColumns, runHref, scheduleText } from "@/components/hubs/bulk";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, DetailGrid, Loading, PageHeader, Panel, StatCard, Tag, btnSecondary, type Column } from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney, toNumber } from "@/lib/format";
import { getBulkGroup, type BulkGroupMember } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

const memberColumns: Column<BulkGroupMember>[] = [
  {
    key: "account_name",
    header: "Recipient",
    render: (m) => <div className="min-w-0"><p className="font-bold text-primary truncate">{m.account_name || "—"}</p><p className="text-[11px] text-outline truncate">{m.alias ? `“${m.alias}”` : ""}</p></div>,
    sortValue: (m) => m.account_name,
  },
  { key: "account_number", header: "Bank account", render: (m) => <div><p className="font-mono text-[12px]">{m.account_number}</p><p className="text-[11px] text-outline">{m.bank_name}{m.bank_code ? ` · ${m.bank_code}` : ""}</p></div> },
  { key: "amount", header: "Amount", align: "right", className: "tabular-nums whitespace-nowrap font-bold", render: (m) => formatMoney(m.amount), sortValue: (m) => toNumber(m.amount) },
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

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Per run" value={formatMoney(g.members_amount)} sub={`${formatCount(g.active_members)} active recipients, before fees`} />
        <StatCard label="Schedule" value={<span className="text-body-lg">{scheduleText(g)}</span>} sub={g.schedule_type ? (g.schedule_active ? "On" : "Off") : undefined} tone={g.schedule_active ? "good" : undefined} />
        <StatCard label="Next run" value={<span className="text-body-lg">{g.schedule_active && g.next_run_at ? formatDateTime(g.next_run_at) : "—"}</span>} />
        <StatCard label="Runs so far" value={formatCount(g.run_count)} sub={g.last_run_at ? `Last ${formatDateTime(g.last_run_at)}` : "Never run"} />
      </div>

      <Panel title="Group">
        <DetailGrid
          items={[
            { label: "Owner", value: <Link className="text-secondary font-bold hover:underline" href={`/users/${g.user_id}`}>{g.user_name || g.user_email}</Link> },
            { label: "Email", value: g.user_email },
            { label: "Narration", value: g.narration || "—" },
            { label: "Schedule type", value: g.schedule_type ? g.schedule_type.replace("_", " ") : "None" },
            { label: "Frequency", value: g.frequency || "—" },
            { label: "Occurrences run", value: formatCount(g.occurrences_run) },
          ]}
        />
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
