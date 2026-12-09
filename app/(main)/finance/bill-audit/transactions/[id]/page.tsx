"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ExceptionModal } from "@/components/finance/ExceptionModal";
import { billHref } from "@/components/finance/billAudit";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, DetailGrid, Loading, PageHeader, Panel, Tag, btnSecondary } from "@/components/ui/kit";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  getBillAuditTransaction, resolveBillAuditException, type ReconException, type SettlementLine,
} from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

export default function BillPaymentAuditPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const { data: e, loading, error, reload } = useApi(() => getBillAuditTransaction(id), `bill-audit:${id}`);
  const [openException, setOpenException] = useState<ReconException | null>(null);

  if (loading && !e) return <Loading label="Loading bill payment..." />;
  if (error && !e) return <Alert tone="error">{error}</Alert>;
  if (!e) return null;

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Bill audit", `#${e.id}`]}
        title={<span className="font-mono break-all">{e.our_reference || `Bill #${e.id}`}</span>}
        description={`${e.provider} · ${e.biller_type}${e.biller ? ` · ${e.biller}` : ""} · ${formatDateTime(e.occurred_at)}`}
        actions={
          <button className={btnSecondary} onClick={() => router.back()}>
            <Icon name="arrow_back" className="text-[16px]" /> Back
          </button>
        }
      />

      <Panel title="Bill">
        <DetailGrid
          items={[
            { label: "Status", value: <Tag value={e.status} /> },
            { label: "Settlement", value: <Tag value={e.settlement_status} /> },
            { label: "Biller type", value: e.biller_type },
            { label: "Biller", value: e.biller || "—" },
            { label: "Biller code", value: <span className="font-mono text-[12px]">{e.biller_code || "—"}</span> },
            { label: "Paid for", value: <span className="font-mono text-[12px]">{e.customer_account || "—"}</span> },
            {
              label: "Customer",
              value: e.user ? <Link className="text-secondary font-bold hover:underline" href={`/users/${e.user}`}>{e.user_email ?? `#${e.user}`}</Link> : "—",
            },
            { label: "Provider reference", value: <span className="font-mono text-[12px] break-all">{e.provider_reference || "—"}</span> },
            { label: "Completed", value: formatDateTime(e.completed_at) },
            { label: "Settled", value: e.settled_at ? `${formatMoney(e.settled_amount)} on ${formatDateTime(e.settled_at)}` : "—" },
          ]}
        />
      </Panel>

      <Panel title="Amounts">
        <DetailGrid
          items={[
            { label: "Bill amount", value: formatMoney(e.gross_amount) },
            { label: "Customer fee", value: formatMoney(e.customer_fee) },
            { label: "Provider commission", value: formatMoney(e.provider_commission) },
            ...(e.remittance_due !== undefined
              ? [{ label: "Owed to us by the provider", value: <span title="Flutterwave settles the bill commission to us">{formatMoney(e.remittance_due)}</span> }]
              : []),
            { label: "Provider cost", value: `${formatMoney(e.provider_cost)} (${e.provider_cost_source})` },
            { label: "Cashback used", value: formatMoney(e.cashback_used) },
            { label: "Cashback cost", value: formatMoney(e.cashback_cost) },
            { label: "VAT", value: formatMoney(e.vat) },
            { label: "Net profit", value: <b className={Number(e.net_profit) < 0 ? "text-error" : ""}>{formatMoney(e.net_profit)}</b> },
          ]}
        />
      </Panel>

      <Panel title="Settlement lines">
        <DataTable<SettlementLine>
          columns={[
            { key: "batch", header: "Batch", render: (l) => `#${l.batch}` },
            { key: "txn_date", header: "Date", className: "whitespace-nowrap", render: (l) => formatDateTime(l.txn_date) },
            { key: "amount", header: "Amount", align: "right", render: (l) => formatMoney(l.amount) },
            { key: "commission", header: "Commission", align: "right", render: (l) => formatMoney(l.commission) },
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
            { key: "created_at", header: "Raised", className: "whitespace-nowrap", render: (x) => formatDateTime(x.created_at) },
          ]}
          rows={e.exceptions}
          rowKey={(x) => x.id}
          empty="No reconciliation exceptions."
          onRowClick={setOpenException}
        />
      </Panel>
      {openException && (
        <ExceptionModal
          id={openException.id}
          initial={openException}
          resolve={resolveBillAuditException}
          entryHref={billHref}
          onClose={() => setOpenException(null)}
          onResolved={reload}
        />
      )}
    </>
  );
}
