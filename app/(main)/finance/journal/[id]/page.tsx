"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ExceptionModal } from "@/components/finance/ExceptionModal";
import { ReportedFee } from "@/components/finance/journal";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, DetailGrid, JsonBlock, Loading, PageHeader, Panel, Tag, btnSecondary } from "@/components/ui/kit";
import { formatDateTime, formatMoney, labelize } from "@/lib/format";
import { getJournalEntry, type ReconException, type SettlementLine } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

export default function JournalEntryPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const { data: e, loading, error, reload } = useApi(() => getJournalEntry(id), `journal:${id}`);
  const [openException, setOpenException] = useState<number | null>(null);

  if (loading && !e) return <Loading label="Loading entry..." />;
  if (error && !e) return <Alert tone="error">{error}</Alert>;
  if (!e) return null;

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Journal", `#${e.id}`]}
        title={<span className="font-mono">{e.our_reference || `Entry #${e.id}`}</span>}
        description={`${e.provider} · ${labelize(e.channel)} · ${formatDateTime(e.occurred_at)}`}
        actions={
          <button className={btnSecondary} onClick={() => router.back()}>
            <Icon name="arrow_back" className="text-[16px]" /> Back
          </button>
        }
      />

      <Panel title="Classification">
        <DetailGrid
          items={[
            { label: "Status", value: <Tag value={e.status} /> },
            { label: "Settlement", value: <Tag value={e.settlement_status} /> },
            { label: "Direction", value: <Tag value={e.direction} /> },
            { label: "Kind", value: labelize(e.kind) },
            { label: "Account role", value: e.account_role ? labelize(e.account_role) : "—" },
            { label: "Biller", value: [e.category, e.biller].filter(Boolean).join(" · ") || "—" },
            {
              label: "Customer",
              value: e.user ? <Link className="text-secondary font-bold hover:underline" href={`/users/${e.user}`}>{e.user_email ?? `#${e.user}`}</Link> : "—",
            },
            { label: "Provider reference", value: <span className="font-mono text-[12px]">{e.provider_reference || "—"}</span> },
            { label: "Session ID", value: <span className="font-mono text-[12px]">{e.session_id || "—"}</span> },
            { label: "Source", value: `${e.source_type} #${e.source_object_id}` },
            { label: "Completed", value: formatDateTime(e.completed_at) },
            { label: "Settled", value: e.settled_at ? `${formatMoney(e.settled_amount)} on ${formatDateTime(e.settled_at)}` : "—" },
          ]}
        />
      </Panel>

      <Panel title="Amounts">
        <DetailGrid
          items={[
            { label: "Gross amount", value: formatMoney(e.gross_amount) },
            { label: "Customer fee", value: formatMoney(e.customer_fee) },
            { label: "Provider cost", value: `${formatMoney(e.provider_cost)} (${e.provider_cost_source})` },
            ...(e.eldorado_fee !== undefined ? [{ label: "Our share of the fee", value: formatMoney(e.eldorado_fee) }] : []),
            ...(e.remittance_due !== undefined ? [{ label: "Owed to us by the provider", value: formatMoney(e.remittance_due) }] : []),
            ...(e.reported_provider_fee !== undefined
              ? [{ label: "Provider's own figure", value: <ReportedFee entry={e} /> }]
              : []),
            { label: "Scheduled cost", value: formatMoney(e.scheduled_cost) },
            { label: "Provider commission", value: formatMoney(e.provider_commission) },
            { label: "Stamp duty", value: formatMoney(e.stamp_duty) },
            { label: "VAT", value: formatMoney(e.vat) },
            { label: "Cashback cost", value: formatMoney(e.cashback_cost) },
            { label: "Agent commission", value: formatMoney(e.agent_commission) },
            { label: "Net profit", value: <b className={Number(e.net_profit) < 0 ? "text-error" : ""}>{formatMoney(e.net_profit)}</b> },
          ]}
        />
      </Panel>

      <Panel title="Settlement lines">
        <DataTable<SettlementLine>
          columns={[
            { key: "batch", header: "Batch", render: (l) => <Link className="text-secondary font-bold hover:underline" href={`/finance/settlements/${l.batch}`}>#{l.batch}</Link> },
            { key: "txn_date", header: "Date", render: (l) => formatDateTime(l.txn_date) },
            { key: "amount", header: "Amount", align: "right", render: (l) => formatMoney(l.amount) },
            { key: "fee", header: "Fee", align: "right", render: (l) => formatMoney(l.fee) },
            { key: "settled_amount", header: "Settled", align: "right", render: (l) => formatMoney(l.settled_amount) },
            { key: "match_status", header: "Match", render: (l) => <Tag value={l.match_status} /> },
          ]}
          rows={e.settlement_lines}
          rowKey={(l) => l.id}
          empty="Not on any provider settlement report yet."
        />
      </Panel>

      <Panel title="Exceptions">
        <DataTable<ReconException>
          columns={[
            { key: "type", header: "Type", render: (x) => <Tag value={x.type} /> },
            { key: "status", header: "Status", render: (x) => <Tag value={x.status} /> },
            { key: "expected", header: "Expected", align: "right", render: (x) => formatMoney(x.expected) },
            { key: "actual", header: "Actual", align: "right", render: (x) => formatMoney(x.actual) },
            { key: "variance", header: "Variance", align: "right", render: (x) => formatMoney(x.variance) },
            { key: "created_at", header: "Raised", render: (x) => formatDateTime(x.created_at) },
          ]}
          rows={e.exceptions}
          rowKey={(x) => x.id}
          empty="No reconciliation exceptions."
          onRowClick={(x) => setOpenException(x.id)}
        />
      </Panel>
      {openException !== null && (
        <ExceptionModal id={openException} onClose={() => setOpenException(null)} onResolved={reload} />
      )}

      {e.source_record && (
        <Panel title="Source record">
          <JsonBlock value={e.source_record} />
        </Panel>
      )}
    </>
  );
}
