"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, DetailGrid, ExportButtons, Loading, NoticeBar, PageHeader, Pager, Panel, SelectField, Tag, btnPrimary,
  btnSecondary, type Notice,
} from "@/components/ui/kit";
import { errorMessage, formatDateTime, formatMoney, labelize } from "@/lib/format";
import {
  MATCH_STATUSES, SETTLEMENTS_PATH, exportFile, getSettlement, reconcileSettlement, type SettlementLine,
} from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

export default function SettlementDetailPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const [matchStatus, setMatchStatus] = useState("");
  const [page, setPage] = useState(1);
  const query = { match_status: matchStatus, page, page_size: 50 };
  const { data, loading, error, reload } = useApi(() => getSettlement(id, query), `${id}:${JSON.stringify(query)}`);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const reconcile = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await reconcileSettlement(id);
      const stats = Object.entries(res.data ?? {}).map(([k, v]) => `${labelize(k)}: ${typeof v === "object" ? JSON.stringify(v) : v}`);
      setNotice({ tone: "success", text: `${res.message}. ${stats.join(" · ")}` });
      reload();
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <Loading label="Loading settlement batch..." />;
  if (error && !data) return <Alert tone="error">{error}</Alert>;
  if (!data) return null;
  const b = data.batch;

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Settlements", `#${b.id}`]}
        title={<span className="flex items-center gap-3">{b.provider} · {b.settlement_date} <Tag value={b.status} /></span>}
        description={`${labelize(b.source)} batch #${b.id}`}
        actions={
          <>
            <Link href="/finance/settlements" className={btnSecondary}>
              <Icon name="arrow_back" className="text-[16px]" /> All batches
            </Link>
            <button className={btnPrimary} disabled={busy} onClick={reconcile}>
              <Icon name="rule" className="text-[16px]" /> {busy ? "Reconciling…" : "Re-run reconciliation"}
            </button>
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {Array.isArray(b.errors) && b.errors.length > 0 && (
        <Alert tone="warning">
          {b.errors.length} parsing issue{b.errors.length === 1 ? "" : "s"}: {b.errors.slice(0, 5).map((e) => (typeof e === "string" ? e : JSON.stringify(e))).join("; ")}
          {b.errors.length > 5 ? "…" : ""}
        </Alert>
      )}
      <Panel title="Batch">
        <DetailGrid
          items={[
            { label: "Lines", value: b.total_count.toLocaleString() },
            { label: "Total amount", value: formatMoney(b.total_amount) },
            { label: "Total fee", value: formatMoney(b.total_fee) },
            { label: "Total settled", value: formatMoney(b.total_settled) },
            {
              label: "Matching",
              value: (
                <span className="flex flex-wrap gap-1">
                  {Object.entries(b.match_counts ?? {}).map(([k, n]) => <Tag key={k} value={k}>{labelize(k)} {n}</Tag>)}
                </span>
              ),
            },
            { label: "Created", value: formatDateTime(b.created_at) },
            { label: "Reconciled", value: formatDateTime(b.reconciled_at) },
          ]}
        />
      </Panel>
      <Panel
        title="Lines"
        actions={
          <>
            <SelectField
              label="Match status"
              value={matchStatus}
              onChange={(v) => {
                setMatchStatus(v);
                setPage(1);
              }}
              options={MATCH_STATUSES}
            />
            <div className="self-end">
              <ExportButtons onExport={(fmt) => exportFile(`${SETTLEMENTS_PATH}${b.id}/`, { match_status: matchStatus }, fmt, `settlement-${b.id}`)} />
            </div>
          </>
        }
      >
        <DataTable<SettlementLine>
          columns={[
            { key: "txn_date", header: "Date", className: "whitespace-nowrap", render: (l) => formatDateTime(l.txn_date) },
            { key: "provider_reference", header: "Provider ref", render: (l) => <span className="font-mono text-[12px]">{l.provider_reference || "—"}</span> },
            { key: "our_reference", header: "Our ref", render: (l) => <span className="font-mono text-[12px]">{l.our_reference || "—"}</span> },
            { key: "direction", header: "Direction", render: (l) => (l.direction ? <Tag value={l.direction} /> : "—") },
            { key: "amount", header: "Amount", align: "right", className: "tabular-nums", render: (l) => formatMoney(l.amount) },
            { key: "fee", header: "Fee", align: "right", className: "tabular-nums", render: (l) => formatMoney(l.fee) },
            { key: "commission", header: "Commission", align: "right", className: "tabular-nums", render: (l) => formatMoney(l.commission) },
            { key: "settled_amount", header: "Settled", align: "right", className: "tabular-nums", render: (l) => formatMoney(l.settled_amount) },
            { key: "match_status", header: "Match", render: (l) => <Tag value={l.match_status} /> },
            {
              key: "matched_entry",
              header: "Journal",
              render: (l) =>
                l.matched_entry ? (
                  <Link className="text-secondary font-bold hover:underline" href={`/finance/journal/${l.matched_entry}`}>#{l.matched_entry}</Link>
                ) : "—",
            },
          ]}
          rows={data.data}
          rowKey={(l) => l.id}
          loading={loading}
          error={error}
          empty="No lines match this filter."
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}
