"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DetailGrid, JsonBlock, Loading, NoticeBar, PageHeader, Panel, Tag, btnPrimary, btnSecondary, type Notice,
} from "@/components/ui/kit";
import { errorMessage, formatDateTime, formatMoney } from "@/lib/format";
import { getWalletAdjustment, requeryWalletAdjustment } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

export default function WalletAdjustmentDetailPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const { data: a, setData, loading, error } = useApi(() => getWalletAdjustment(id), `adj:${id}`);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const requery = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await requeryWalletAdjustment(id);
      setData(res.data);
      setNotice({ tone: res.data.status === "failed" ? "error" : "success", text: `9PSB status: ${res.data.status}` });
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  if (loading && !a) return <Loading label="Loading adjustment..." />;
  if (error && !a) return <Alert tone="error">{error}</Alert>;
  if (!a) return null;

  const unconfirmed = ["pending", "processing", "unknown"].includes(a.status);
  const ledgerPending = a.status === "completed" && a.update_ledger && !a.ledger_updated;

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Wallet adjustments", `#${a.id}`]}
        title={
          <span className="flex items-center gap-3">
            {a.type === "credit" ? "Credit" : "Debit"} {formatMoney(a.amount)} <Tag value={a.status} />
          </span>
        }
        description={<span className="font-mono">{a.transaction_id}</span>}
        actions={
          <>
            <Link href="/finance/adjustments" className={btnSecondary}>
              <Icon name="arrow_back" className="text-[16px]" /> All adjustments
            </Link>
            <button className={btnPrimary} disabled={busy} onClick={requery}>
              <Icon name="sync" className="text-[16px]" /> {busy ? "Requerying…" : "Requery 9PSB"}
            </button>
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {unconfirmed && (
        <Alert tone="warning">
          9PSB hasn&apos;t confirmed this adjustment yet. Do not submit it again; use Requery to check its status. Requery never resends money.
        </Alert>
      )}
      {ledgerPending && (
        <Alert tone="warning">9PSB completed the adjustment but the in-app ledger post failed{a.error ? `: ${a.error}` : ""}. Requery retries the ledger post.</Alert>
      )}
      {a.status === "failed" && a.error && <Alert tone="error">{a.error}</Alert>}

      <Panel title="Adjustment">
        <DetailGrid
          items={[
            { label: "Account number", value: <span className="font-mono">{a.account_number}</span> },
            {
              label: "Customer",
              value: a.user ? <Link className="text-secondary font-bold hover:underline" href={`/users/${a.user}`}>{a.user_email ?? `#${a.user}`}</Link> : "—",
            },
            { label: "Amount", value: formatMoney(a.amount) },
            { label: "Update ledger", value: a.update_ledger ? "Yes" : "No (9PSB wallet only)" },
            { label: "Ledger updated", value: a.update_ledger ? (a.ledger_updated ? "Yes" : "No") : "—" },
            { label: "Requested by", value: a.requested_by_email ?? "—" },
            { label: "Created", value: formatDateTime(a.created_at) },
            { label: "Updated", value: formatDateTime(a.updated_at) },
            { label: "Completed", value: formatDateTime(a.completed_at) },
          ]}
        />
        <div className="px-4 pb-4">
          <p className="text-[10px] font-bold text-outline uppercase">Reason</p>
          <p className="text-body-sm whitespace-pre-wrap">{a.reason}</p>
        </div>
      </Panel>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel title="9PSB response"><JsonBlock value={a.provider_response} /></Panel>
        <Panel title="9PSB confirmation (requery)"><JsonBlock value={a.confirmation_response} /></Panel>
      </div>
    </>
  );
}
