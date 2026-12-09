"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Chips, StackBar } from "@/components/hubs/parts";
import { ITEM_COLORS, RunStatus, groupHref, scheduleHref } from "@/components/hubs/bulk";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, DetailGrid, Loading, PageHeader, Panel, StatCard, Tag, btnSecondary, type Column } from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney, toNumber } from "@/lib/format";
import { getBulkRun, type BulkRunItem } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

const n = (v: unknown) => toNumber(v) ?? 0;

const itemColumns: Column<BulkRunItem>[] = [
  {
    key: "account_name",
    header: "Recipient",
    render: (i) => (
      <div className="min-w-0">
        <p className="font-bold text-primary truncate">{i.account_name || "—"}</p>
        <p className="text-[11px] text-outline truncate">{i.alias ? `“${i.alias}”` : ""}</p>
      </div>
    ),
    sortValue: (i) => i.account_name,
  },
  {
    key: "account_number",
    header: "Bank account",
    render: (i) => <div><p className="font-mono text-[12px]">{i.account_number}</p><p className="text-[11px] text-outline">{i.bank_name}{i.bank_code ? ` · ${i.bank_code}` : ""}</p></div>,
  },
  { key: "amount", header: "Amount", align: "right", className: "tabular-nums whitespace-nowrap", render: (i) => formatMoney(i.amount), sortValue: (i) => n(i.amount) },
  { key: "fee", header: "Fee", align: "right", className: "tabular-nums whitespace-nowrap", render: (i) => formatMoney(i.fee), sortValue: (i) => n(i.fee) },
  { key: "stamp_duty", header: "Stamp duty", align: "right", className: "tabular-nums whitespace-nowrap", render: (i) => formatMoney(i.stamp_duty) },
  { key: "total", header: "Total", align: "right", className: "tabular-nums whitespace-nowrap font-bold", render: (i) => formatMoney(i.total), sortValue: (i) => n(i.total) },
  {
    key: "provider_fee",
    header: "9PSB fee",
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (i) => (i.provider_fee === null ? <span className="text-outline">—</span> : formatMoney(i.provider_fee)),
    sortValue: (i) => n(i.provider_fee),
  },
  { key: "status", header: "Status", render: (i) => <Tag value={i.status} />, sortValue: (i) => i.status },
  {
    key: "transaction_id",
    header: "Transfer",
    render: (i) =>
      i.transaction_id ? (
        <div className="min-w-0">
          <Link href={`/transactions/${i.transaction_id}`} onClick={(e) => e.stopPropagation()} className="font-mono text-[12px] text-secondary font-bold hover:underline">
            {i.transaction_id}
          </Link>
          {i.provider_reference && <p className="text-[11px] text-outline font-mono truncate">9PSB {i.provider_reference}</p>}
        </div>
      ) : (
        <span className="text-[11px] text-[#C62828] font-bold">Never created</span>
      ),
  },
];

export default function BulkRunPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const { data: r, loading, error } = useApi(() => getBulkRun(id), `bulk-run:${id}`);
  const [status, setStatus] = useState("");

  if (loading && !r) return <Loading label="Loading run..." />;
  if (error && !r) return <Alert tone="error">{error}</Alert>;
  if (!r) return null;

  const items = status ? r.items.filter((i) => i.status === status) : r.items;
  const statuses = [...new Set(r.items.map((i) => i.status))];
  const providerFees = r.items.reduce((s, i) => s + n(i.provider_fee), 0);
  // A reversed transfer was sent, then returned; its money (charges included) is refunded like a failure.
  const reversed = r.items.filter((i) => i.status === "reversed").length;
  const neverStarted = r.trigger === "scheduled" && r.status === "failed" && r.items.length === 0;

  return (
    <>
      <PageHeader
        crumbs={["Hubs", "Bulk Transfer Hub", `Run #${r.id}`]}
        title={<span className="flex flex-wrap items-center gap-2">{r.group_name || "Bulk transfer"} <RunStatus status={r.status} /></span>}
        description={`Run #${r.id} · ${r.trigger === "scheduled" ? `Scheduled payment${r.schedule_id ? ` #${r.schedule_id}` : ""}` : "Paid now"} · started ${formatDateTime(r.created_at)}`}
        actions={
          <button className={btnSecondary} onClick={() => router.back()}>
            <Icon name="arrow_back" className="text-[16px]" /> Back
          </button>
        }
      />

      {r.failure_reason && <Alert tone="error"><b>Failure reason:</b> {r.failure_reason}</Alert>}
      {neverStarted && (
        <Alert tone="info">This scheduled payment never started, so nobody was paid and nothing was debited. The customer got a push notification; a recurring schedule moves on to its next date.</Alert>
      )}
      {reversed > 0 && (
        <Alert tone="warning">{formatCount(reversed)} transfer{reversed === 1 ? " was" : "s were"} reversed by the recipient&apos;s bank. The full debit, charges included, was refunded to the customer.</Alert>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Reached recipients" value={formatMoney(r.amount_completed)} sub={`of ${formatMoney(r.amount_total)}`} tone={n(r.amount_failed) > 0 ? "warn" : "good"} />
        <StatCard label="Not paid" value={formatMoney(r.amount_failed)} sub={`${formatCount(r.items_failed)} recipient${n(r.items_failed) === 1 ? "" : "s"}`} tone={n(r.amount_failed) > 0 ? "bad" : undefined} />
        <StatCard label="Fees charged" value={formatMoney(r.fee_total)} sub={`9PSB charged ${formatMoney(providerFees)}`} />
        <StatCard label="Grand total" value={formatMoney(r.grand_total)} sub={`VAT ${formatMoney(r.vat_total)} · stamp duty ${formatMoney(r.stamp_duty_total)}`} />
      </div>

      <Panel title="Run">
        <div className="px-4 pt-4">
          <StackBar
            parts={[
              { key: "completed", label: "Paid", value: n(r.items_completed), color: ITEM_COLORS.completed },
              { key: "pending", label: "Pending", value: n(r.items_pending), color: ITEM_COLORS.pending },
              { key: "failed", label: reversed ? "Failed or reversed" : "Failed", value: n(r.items_failed), color: ITEM_COLORS.failed },
            ]}
          />
        </div>
        <DetailGrid
          items={[
            { label: "Customer", value: <Link className="text-secondary font-bold hover:underline" href={`/users/${r.user_id}`}>{r.user_name || r.user_email}</Link> },
            { label: "Email", value: r.user_email },
            { label: "Group", value: r.group_id ? <Link className="text-secondary font-bold hover:underline" href={groupHref(r.group_id)}>{r.group_name || `#${r.group_id}`}</Link> : "—" },
            {
              label: "Scheduled payment",
              value: r.schedule_id ? <Link className="text-secondary font-bold hover:underline" href={scheduleHref(r.schedule_id)}>#{r.schedule_id}</Link> : "—",
            },
            { label: "Scheduled for", value: r.scheduled_for ? formatDateTime(r.scheduled_for) : "—" },
            { label: "Started", value: formatDateTime(r.created_at) },
            { label: "Finished", value: r.completed_at ? formatDateTime(r.completed_at) : "Still processing" },
          ]}
        />
      </Panel>

      <Panel title={`Recipients (${formatCount(r.items.length)})`} actions={<span className="text-[11px] text-outline">Click a transfer ID to open it</span>}>
        {statuses.length > 1 && (
          <div className="px-4 pt-3">
            <Chips
              label="Status"
              value={status}
              onChange={setStatus}
              options={[{ value: "", label: "All", count: r.items.length }, ...statuses.map((s) => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1), count: r.items.filter((i) => i.status === s).length }))]}
            />
          </div>
        )}
        <DataTable columns={itemColumns} rows={items} rowKey={(i) => i.id} empty="No recipients." />
      </Panel>
    </>
  );
}
