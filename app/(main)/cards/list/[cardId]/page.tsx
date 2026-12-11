"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { CardActionModal, CardStateTag, CustomerCell, NoAccess, TestTag, forbidden, paymentColumns } from "@/components/cards/parts";
import { Chips } from "@/components/hubs/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, DetailGrid, JsonBlock, Loading, NoticeBar, PageHeader, Pager, Panel, Tag, btnDanger, btnSecondary, type Column, type Notice,
} from "@/components/ui/kit";
import { formatCount, formatDateTime } from "@/lib/format";
import {
  CARD_TXN_TYPES, cardActions, formatCardMoney, getCard, listCardTransactions, type CardAction, type CardTransaction,
} from "@/lib/cardsApi";
import { useApi, useFilters } from "@/lib/useApi";

const ACTION_BUTTON: Record<CardAction, { label: string; icon: string }> = {
  freeze: { label: "Freeze", icon: "ac_unit" },
  unfreeze: { label: "Unfreeze", icon: "sunny" },
  block: { label: "Block", icon: "block" },
  unblock: { label: "Unblock", icon: "lock_open" },
};

export default function CardDetailPage() {
  const id = decodeURIComponent(useParams<{ cardId: string }>()?.cardId ?? "");
  const router = useRouter();
  const [live, setLive] = useState(false);
  const card = useApi(() => getCard(id, live), `card:${id}:${live}`);
  const [action, setAction] = useState<CardAction | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const c = card.data;

  if (forbidden(card.error)) return <NoAccess what="Cards" permission="view card" />;
  if (card.error && !c) return <Alert tone="error">{card.error}</Alert>;
  if (!c) return <Loading label="Loading card..." />;

  const actions = cardActions(c);
  const issuer = c.issuer_balance as { error?: string } | Record<string, unknown> | undefined;

  return (
    <>
      <PageHeader
        crumbs={["Cards", "All cards", c.masked_number ?? c.card_id]}
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span className="font-mono">{c.masked_number ?? c.card_id}</span>
            <CardStateTag card={c} />
            <TestTag livemode={c.livemode} />
          </span>
        }
        description={[c.brand, c.card_type, c.currency, c.alias && `“${c.alias}”`].filter(Boolean).join(" · ")}
        actions={
          <>
            {actions.map((a) => (
              <button key={a} className={a === "block" ? btnDanger : btnSecondary} onClick={() => setAction(a)}>
                <Icon name={ACTION_BUTTON[a].icon} className="text-[16px]" /> {ACTION_BUTTON[a].label}
              </button>
            ))}
            <button className={btnSecondary} onClick={() => (live ? card.reload() : setLive(true))} disabled={card.loading}>
              <Icon name="sync" className="text-[16px]" /> {card.loading && live ? "Asking the issuer…" : "Check balance with issuer"}
            </button>
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {c.state === "deleted" && <Alert tone="info">This card is deleted{c.delete_reason ? `: ${c.delete_reason}` : ""}. Its status can&apos;t be changed.</Alert>}
      {(c.blocked_due_to_fraud || c.blocked_for_multiple_failures) && (
        <Alert tone="error">
          Blocked {c.blocked_due_to_fraud ? `for fraud${c.fraud_reason ? `: ${c.fraud_reason}` : ""}` : "after too many failed transactions"}. The customer can&apos;t unfreeze it until it&apos;s unblocked.
        </Alert>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Balance label="Balance" value={formatCardMoney(c.balance, c.currency)} />
        <Balance label="Available" value={formatCardMoney(c.available_balance, c.currency)} />
        <Balance label="Book balance" value={formatCardMoney(c.book_balance, c.currency)} />
      </div>
      {live && issuer !== undefined && (
        issuer && typeof issuer === "object" && "error" in issuer ? (
          <Alert tone="warning">Couldn&apos;t read the balance from the issuer: {String(issuer.error)}</Alert>
        ) : (
          <Panel title="Balance at the issuer" actions={<span className="text-[11px] text-outline">Asked just now</span>}>
            <IssuerBalance value={issuer} currency={c.currency} />
          </Panel>
        )
      )}

      <Panel title="Card">
        <DetailGrid
          items={[
            { label: "Customer", value: <CustomerCell user={c.user} /> },
            { label: "Card id", value: <span className="font-mono text-[12px]">{c.card_id}</span> },
            { label: "Limit", value: c.limit_display ?? "—" },
            { label: "Expiry", value: c.expiry ?? "—" },
            {
              label: "Cardholder",
              value: c.cardholder ? (
                <span className="inline-flex items-center gap-1 flex-wrap">
                  <Link href={`/cards/cardholders/${encodeURIComponent(c.cardholder.cardholder_id)}`} className="font-mono text-[12px] text-secondary font-bold hover:underline">
                    {c.cardholder.cardholder_id}
                  </Link>
                  <Tag value={c.cardholder.kyc_status} />
                  {!c.cardholder.is_active && <Tag tone="red">Inactive</Tag>}
                </span>
              ) : "—",
            },
            { label: "Failed transactions", value: formatCount(c.failure_count ?? 0) },
            { label: "Fraud reason", value: c.fraud_reason || "—" },
            { label: "Created", value: formatDateTime(c.created_at) },
            { label: "Updated", value: formatDateTime(c.updated_at) },
          ]}
        />
      </Panel>

      <Panel
        title="Recent payments"
        actions={<Link href={`/cards/payments?card=${encodeURIComponent(c.card_id)}`} className="text-[12px] font-bold text-secondary hover:underline">All payments for this card</Link>}
      >
        <DataTable
          columns={paymentColumns}
          rows={c.recent_payments ?? []}
          rowKey={(p) => p.reference}
          empty="No payments for this card yet."
          onRowClick={(p) => router.push(`/cards/payments/${encodeURIComponent(p.reference)}`)}
        />
      </Panel>

      <Transactions cardId={c.card_id} currency={c.currency} />

      {(c.billing_address !== undefined || c.appearance !== undefined) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {c.billing_address !== undefined && <Panel title="Billing address"><JsonBlock value={c.billing_address} /></Panel>}
          {c.appearance !== undefined && <Panel title="Appearance"><JsonBlock value={c.appearance} /></Panel>}
        </div>
      )}

      {action && (
        <CardActionModal
          card={c}
          action={action}
          onClose={() => setAction(null)}
          onDone={(message, updated) => {
            setAction(null);
            setNotice({ tone: "success", text: message });
            if (updated) card.setData({ ...c, ...updated });
            card.reload();
          }}
        />
      )}
    </>
  );
}

function Balance({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white p-4 rounded-xl border border-outline-variant">
      <p className="text-[10px] text-outline uppercase tracking-wider font-bold mb-1">{label}</p>
      <p className="text-headline-md font-bold text-primary tabular-nums">{value}</p>
    </div>
  );
}

/** The issuer's answer: a number, or an object of balances, shown as found. */
function IssuerBalance({ value, currency }: { value: unknown; currency: string }) {
  if (typeof value === "number" || typeof value === "string") return <p className="p-4 text-headline-md font-bold text-primary">{formatCardMoney(value, currency)}</p>;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => typeof v !== "object" || v === null);
    if (entries.length) return <DetailGrid items={entries.map(([k, v]) => ({ label: k.replace(/_/g, " "), value: v === null ? "—" : String(v) }))} />;
  }
  return <JsonBlock value={value} />;
}

const txnColumns = (currency: string): Column<CardTransaction>[] => [
  { key: "type", header: "Type", render: (t) => <Tag value={t.type} tone={t.type === "CREDIT" || t.type === "REFUND" || t.type === "REVERSAL" ? "green" : t.type === "DECLINED" ? "red" : t.type === "FEE" ? "amber" : "blue"} /> },
  {
    key: "description",
    header: "Description",
    render: (t) => (
      <div className="min-w-0">
        <p className="truncate max-w-[22rem]">{String(t.description ?? t.narration ?? t.merchant_name ?? t.merchant ?? "—")}</p>
        {(t.reference ?? t.transaction_reference) && <p className="font-mono text-[11px] text-on-surface-variant">{String(t.reference ?? t.transaction_reference)}</p>}
      </div>
    ),
  },
  { key: "amount", header: "Amount", align: "right", render: (t) => formatCardMoney(t.amount, t.currency ?? currency) },
  { key: "status", header: "Status", render: (t) => (t.status ? <Tag value={t.status} /> : "—") },
  { key: "created_at", header: "When", render: (t) => formatDateTime(t.created_at) },
];

function Transactions({ cardId, currency }: { cardId: string; currency: string }) {
  const { filters, set, page, setPage } = useFilters({ type: "" });
  const query = { ...filters, page };
  const txns = useApi(() => listCardTransactions(cardId, query), `card-txns:${cardId}:${JSON.stringify(query)}`);
  const [open, setOpen] = useState<CardTransaction | null>(null);
  return (
    <Panel title={txns.data ? `Transactions (${formatCount(txns.data.count)})` : "Transactions"}>
      <div className="p-3 border-b border-outline-variant">
        <Chips label="Type" value={filters.type} onChange={(v) => set("type", v)} options={[{ value: "", label: "All" }, ...CARD_TXN_TYPES.map((t) => ({ value: t, label: t.charAt(0) + t.slice(1).toLowerCase() }))]} />
      </div>
      <DataTable
        columns={txnColumns(currency)}
        rows={txns.data?.data ?? []}
        rowKey={(t, i) => String(t.id ?? t.reference ?? i)}
        loading={txns.loading}
        error={txns.data ? null : forbidden(txns.error) ? "You don't have permission to see card transactions." : txns.error}
        empty="No transactions from the issuer yet."
        onRowClick={(t) => setOpen(open === t ? null : t)}
      />
      {open && (
        <div className="border-t border-outline-variant">
          <p className="px-4 pt-3 text-[10px] font-bold text-outline uppercase">Full record</p>
          <JsonBlock value={open} />
        </div>
      )}
      <Pager meta={txns.data} onPage={setPage} />
    </Panel>
  );
}
