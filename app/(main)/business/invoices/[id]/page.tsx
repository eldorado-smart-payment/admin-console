"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import {
  ACTION_TEXT, ActionButtons, CopyLink, InvoiceStateTag, NoAccess, OwnerCell, ReasonModal, actionEffect, forbidden,
} from "@/components/business/parts";
import { Alert, DetailGrid, JsonBlock, Loading, NoticeBar, PageHeader, Panel, Tag, type Notice } from "@/components/ui/kit";
import { formatCurrency, formatDateTime, labelize } from "@/lib/format";
import { invoiceBlock, invoices, recordActions, type RecordAction } from "@/lib/businessApi";
import { useApi } from "@/lib/useApi";

export default function InvoicePage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const invoice = useApi(() => invoices.get(id), `biz-invoice:${id}`);
  const [acting, setActing] = useState<RecordAction | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const i = invoice.data;

  if (forbidden(invoice.error)) return <NoAccess what="Invoices" permission="view invoice" />;
  if (invoice.error && !i) return <Alert tone="error">{invoice.error}</Alert>;
  if (!i) return <Loading label="Loading invoice..." />;

  const pay = i.payment;

  return (
    <>
      <PageHeader
        crumbs={["Payment links & invoices", "Invoices", i.invoice_id]}
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            {formatCurrency(i.amount, i.currency)} <InvoiceStateTag invoice={i} />
          </span>
        }
        description={i.description || `Invoice ${i.invoice_id}`}
        actions={<ActionButtons actions={recordActions(i, invoiceBlock(i))} onPick={setActing} />}
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {i.is_deleted && <Alert tone="info">This invoice is deleted and its pay page doesn&apos;t work. Restoring it brings it back switched off.</Alert>}
      {!i.is_deleted && !i.is_active && <Alert tone="warning">This invoice is switched off: its pay page doesn&apos;t work.</Alert>}
      {i.is_overdue && !i.is_deleted && <Alert tone="error">Overdue: it was due on {i.due_date} and isn&apos;t paid.</Alert>}

      <Panel title="Invoice">
        <DetailGrid
          items={[
            { label: "From", value: <OwnerCell owner={i.owner} /> },
            {
              label: "To",
              value: (
                <div>
                  <p>{i.receiver_name || "—"}</p>
                  <p className="text-[11px] text-on-surface-variant">{[i.email, i.receiver_phone_number].filter(Boolean).join(" · ")}</p>
                  {i.recipient_user_id && (
                    <Link href={`/users/${i.recipient_user_id}`} className="text-[11px] font-bold text-secondary hover:underline">Also our customer #{i.recipient_user_id}</Link>
                  )}
                </div>
              ),
            },
            { label: "Receiver address", value: i.receiver_address || "—" },
            { label: "Amount", value: formatCurrency(i.amount, i.currency) },
            { label: "Type", value: i.invoice_type ? labelize(i.invoice_type.toLowerCase()) : "—" },
            { label: "Due", value: i.due_date ?? "—" },
            { label: "Status", value: i.status ? <Tag value={i.status} /> : "—" },
            { label: "Invoice id", value: <span className="font-mono text-[12px] break-all">{i.invoice_id}</span> },
            { label: "Created", value: formatDateTime(i.created_at) },
            { label: "Updated", value: formatDateTime(i.updated_at) },
          ]}
        />
        <div className="px-4 pb-4">
          <p className="text-[10px] font-bold text-outline uppercase">Pay page</p>
          <CopyLink href={i.pay_link} />
        </div>
      </Panel>

      <Items items={i.items} currency={i.currency} />

      <Panel title="Payment">
        {!pay ? (
          <p className="p-4 text-body-sm text-on-surface-variant">The payer hasn&apos;t opened the pay page yet.</p>
        ) : (
          <DetailGrid
            items={[
              { label: "Status", value: <span className="inline-flex gap-1 flex-wrap"><Tag value={pay.status} />{pay.is_success && <Tag tone="green">Success</Tag>}{pay.is_accepted && <Tag tone="blue">Accepted</Tag>}{pay.is_rejected && <Tag tone="red">Rejected</Tag>}</span> },
              { label: "Amount", value: formatCurrency(pay.amount, i.currency) },
              { label: "Payer", value: pay.payer || "—" },
              { label: "Gateway", value: pay.payment_gateway || "—" },
              { label: "Transaction id", value: <span className="font-mono text-[12px] break-all">{pay.transaction_id ?? "—"}</span> },
              { label: "Opened", value: formatDateTime(pay.created_at) },
            ]}
          />
        )}
      </Panel>
      {i.owner && (
        <p className="text-body-sm">
          <Link href={`/business/invoices?user=${i.owner.id}`} className="font-bold text-secondary hover:underline">All of this customer&apos;s invoices</Link>
          {" · "}
          <Link href={`/business/invoices/metrics?user=${i.owner.id}`} className="font-bold text-secondary hover:underline">Their invoice metrics</Link>
        </p>
      )}

      {acting && (
        <ReasonModal
          title={`${ACTION_TEXT[acting].label} this invoice`}
          effect={actionEffect(acting, "invoice")}
          button={ACTION_TEXT[acting].label}
          danger={ACTION_TEXT[acting].danger}
          onClose={() => setActing(null)}
          run={async (reason) => {
            const res = await invoices.act(i.id, acting, reason);
            setActing(null);
            setNotice({ tone: "success", text: res.message || "Invoice updated." });
            if (res.data && typeof res.data === "object" && "id" in res.data) invoice.setData({ ...i, ...res.data });
            invoice.reload();
          }}
        />
      )}
    </>
  );
}

/** Line items: a table when they're a list of objects, as given otherwise. */
function Items({ items, currency }: { items: unknown; currency: string | null }) {
  if (items === null || items === undefined || (Array.isArray(items) && items.length === 0)) return null;
  if (!Array.isArray(items) || !items.every((x) => x && typeof x === "object" && !Array.isArray(x))) {
    return <Panel title="Items"><JsonBlock value={items} /></Panel>;
  }
  const rows = items as Record<string, unknown>[];
  const keys: string[] = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k);
  const money = (k: string) => /price|amount|total|cost|rate/i.test(k);
  return (
    <Panel title={`Items (${rows.length})`}>
      <div className="overflow-x-auto">
        <table className="w-full text-body-sm">
          <thead>
            <tr className="text-left text-[10px] uppercase text-outline border-b border-outline-variant">
              {keys.map((k) => <th key={k} className={`px-4 py-2 ${money(k) || k === "qty" || k === "quantity" ? "text-right" : ""}`}>{labelize(k)}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {rows.map((r, n) => (
              <tr key={n}>
                {keys.map((k) => {
                  const v = r[k];
                  const shown = v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : money(k) ? formatCurrency(v, currency) : String(v);
                  return <td key={k} className={`px-4 py-2 ${money(k) || k === "qty" || k === "quantity" ? "text-right tabular-nums" : ""}`}>{shown}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
