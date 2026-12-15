"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import {
  ACTION_TEXT, ActionButtons, CopyLink, LinkStateTag, NoAccess, OwnerCell, ReasonModal, actionEffect, forbidden,
} from "@/components/business/parts";
import { Alert, DetailGrid, Loading, NoticeBar, PageHeader, Panel, type Notice } from "@/components/ui/kit";
import { formatCount, formatCurrency, formatDateTime, labelize } from "@/lib/format";
import { linkBlock, paymentLinks, recordActions, type RecordAction } from "@/lib/businessApi";
import { useApi } from "@/lib/useApi";

export default function PaymentLinkPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const link = useApi(() => paymentLinks.get(id), `biz-link:${id}`);
  const [acting, setActing] = useState<RecordAction | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const l = link.data;

  if (forbidden(link.error)) return <NoAccess what="Payment links" permission="view payment link" />;
  if (link.error && !l) return <Alert tone="error">{link.error}</Alert>;
  if (!l) return <Loading label="Loading payment link..." />;

  return (
    <>
      <PageHeader
        crumbs={["Payment links & invoices", "Payment links", l.reference_id ?? String(l.id)]}
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            {l.description || "Payment link"} <LinkStateTag link={l} />
          </span>
        }
        description={l.amount === null ? "Open amount: the payer chooses how much." : formatCurrency(l.amount, l.currency)}
        actions={<ActionButtons actions={recordActions(l, linkBlock(l))} onPick={setActing} />}
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {l.is_deleted && <Alert tone="info">This link is deleted and its pay page doesn&apos;t work. Restoring it brings it back switched off.</Alert>}
      {!l.is_deleted && !l.is_active && <Alert tone="warning">This link is switched off: its pay page doesn&apos;t work.</Alert>}
      {l.is_completed && <Alert tone="info">This link is completed, so it can&apos;t be switched back on.</Alert>}

      <div className="grid gap-4 lg:grid-cols-[1fr_auto] items-start">
        <Panel title="Payment link">
          <DetailGrid
            items={[
              { label: "Owner", value: <OwnerCell owner={l.owner} /> },
              { label: "Amount", value: l.amount === null ? "Open amount" : formatCurrency(l.amount, l.currency) },
              { label: "Payment method", value: l.payment_method ? labelize(l.payment_method) : "—" },
              { label: "Status", value: l.status ? labelize(l.status) : "—" },
              { label: "Pay page views", value: formatCount(l.view_count) },
              { label: "Last viewed", value: l.last_viewed_at ? formatDateTime(l.last_viewed_at) : "Never" },
              { label: "Reference", value: <span className="font-mono text-[12px]">{l.reference_id ?? "—"}</span> },
              { label: "Link id", value: <span className="font-mono text-[12px] break-all">{l.payment_link_id}</span> },
              { label: "Created", value: formatDateTime(l.created_at) },
            ]}
          />
          <div className="px-4 pb-4">
            <p className="text-[10px] font-bold text-outline uppercase">Pay page</p>
            <CopyLink href={l.link} />
          </div>
        </Panel>
        {l.qr_code_url && (
          <Panel title="QR code">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={l.qr_code_url} alt="The link's QR code" className="w-48 h-48 m-4 object-contain" />
          </Panel>
        )}
      </div>
      {l.owner && (
        <p className="text-body-sm">
          <Link href={`/business/links?user=${l.owner.id}`} className="font-bold text-secondary hover:underline">All of this customer&apos;s payment links</Link>
          {" · "}
          <Link href={`/business/links/metrics?user=${l.owner.id}`} className="font-bold text-secondary hover:underline">Their link metrics</Link>
        </p>
      )}

      {acting && (
        <ReasonModal
          title={`${ACTION_TEXT[acting].label} this payment link`}
          effect={actionEffect(acting, "payment link")}
          button={ACTION_TEXT[acting].label}
          danger={ACTION_TEXT[acting].danger}
          onClose={() => setActing(null)}
          run={async (reason) => {
            const res = await paymentLinks.act(l.id, acting, reason);
            setActing(null);
            setNotice({ tone: "success", text: res.message || "Payment link updated." });
            if (res.data && typeof res.data === "object" && "id" in res.data) link.setData(res.data);
            link.reload();
          }}
        />
      )}
    </>
  );
}
