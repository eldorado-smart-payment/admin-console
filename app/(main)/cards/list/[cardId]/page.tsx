"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { CardActionModal, CardStateTag, CustomerCell, NoAccess, TestTag, deleteFailure, forbidden, paymentColumns, wipeFailure } from "@/components/cards/parts";
import { Chips } from "@/components/hubs/parts";
import { ReasonModal } from "@/components/support/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, DetailGrid, Field, JsonBlock, Loading, NoticeBar, PageHeader, Pager, Panel, Tag, btnDanger, btnSecondary, inputCls, type Column, type Notice,
} from "@/components/ui/kit";
import { formatCount, formatDateTime } from "@/lib/format";
import {
  CARD_TXN_TYPES, ISSUER_BALANCE_FIELDS, cardActions, deleteCard, formatCardMoney, fromMinor, getCard, issuerError, listCardTransactions, resetCardFailures, wipeCard,
  type CardAction, type CardDetail, type CardTransaction, type IssuerBalance,
} from "@/lib/cardsApi";
import { useApi, useFilters } from "@/lib/useApi";

const ACTION_BUTTON: Record<CardAction, { label: string; icon: string }> = {
  freeze: { label: "Freeze", icon: "ac_unit" },
  unfreeze: { label: "Unfreeze", icon: "sunny" },
  block: { label: "Block", icon: "block" },
  unblock: { label: "Unblock", icon: "lock_open" },
};

type RecordAction = "reset-failures" | "delete" | "wipe";

/** The contract's defaults; the real values are MAX_FAILURES_FOR_BLOCK / _DELETE under Pricing settings. */
const BLOCK_AT = 3;
const DELETE_AT = 5;

export default function CardDetailPage() {
  const id = decodeURIComponent(useParams<{ cardId: string }>()?.cardId ?? "");
  const router = useRouter();
  const [live, setLive] = useState(false);
  const card = useApi(() => getCard(id, live), `card:${id}:${live}`);
  const [action, setAction] = useState<CardAction | null>(null);
  const [recordAction, setRecordAction] = useState<RecordAction | null>(null);
  const [confirmId, setConfirmId] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const c = card.data;

  if (forbidden(card)) return <NoAccess what="Cards" permission="view card" />;
  if (card.error && !c) return <Alert tone="error">{card.error}</Alert>;
  if (!c) return <Loading label="Loading card..." />;

  const actions = cardActions(c);
  const failures = c.failure_count ?? 0;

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
            {c.state !== "deleted" && failures > 0 && (
              <button className={btnSecondary} onClick={() => setRecordAction("reset-failures")}>
                <Icon name="restart_alt" className="text-[16px]" /> Reset failures
              </button>
            )}
            {c.state !== "deleted" ? (
              <button className={btnDanger} onClick={() => setRecordAction("delete")}>
                <Icon name="delete" className="text-[16px]" /> Delete card
              </button>
            ) : (
              <button className={btnDanger} onClick={() => setRecordAction("wipe")} title="Owner or superadmin only">
                <Icon name="delete_forever" className="text-[16px]" /> Erase record
              </button>
            )}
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
      {c.state !== "deleted" && !c.blocked_for_multiple_failures && failures > 0 && (
        <Alert tone={failures >= BLOCK_AT - 1 ? "warning" : "info"}>
          {formatCount(failures)} declined transaction{failures === 1 ? "" : "s"} in a row. By default the card is blocked after {BLOCK_AT} and deleted after {DELETE_AT}
          {" "}(<Link href="/cards/settings" className="font-bold text-secondary hover:underline">MAX_FAILURES_FOR_BLOCK / _DELETE</Link>). Reset failures if the declines weren&apos;t the customer&apos;s fault.
        </Alert>
      )}
      {live && c.issuer_balance != null && (
        issuerError(c.issuer_balance) ? (
          <Alert tone="warning">Couldn&apos;t read the balance from the issuer: {issuerError(c.issuer_balance)}</Alert>
        ) : (
          <Panel title="Balance at the issuer" actions={<span className="text-[11px] text-outline">Asked just now</span>}>
            <IssuerBalanceGrid value={c.issuer_balance as IssuerBalance} currency={c.currency} />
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
            { label: "Declines in a row", value: formatCount(failures) },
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

      {(c.billing_address || c.appearance) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {c.billing_address && <Panel title="Billing address"><BillingAddressBlock value={c.billing_address} /></Panel>}
          {c.appearance && <Panel title="Appearance"><AppearanceBlock value={c.appearance} /></Panel>}
        </div>
      )}

      {recordAction && (
        <ReasonModal
          title={`${recordAction === "reset-failures" ? "Reset failures on" : recordAction === "delete" ? "Delete" : "Erase"} ${c.masked_number ?? c.card_id}`}
          button={recordAction === "reset-failures" ? "Reset failures" : recordAction === "delete" ? "Delete card" : "Erase for good"}
          danger={recordAction !== "reset-failures"}
          ready={recordAction !== "wipe" || confirmId.trim() === c.card_id}
          effect={
            recordAction === "reset-failures" ? (
              <p>
                Sets the declined-transaction count ({formatCount(failures)}) back to 0, so the next declines don&apos;t block or delete the card. It doesn&apos;t
                unblock the card; use Unblock for that.
              </p>
            ) : recordAction === "delete" ? (
              <>
                <p>Deletes the card at the issuer and marks it deleted. The customer is notified and can&apos;t use it again. This can&apos;t be undone.</p>
                <p>The issuer&apos;s live balance is checked first: a card that still holds money, or has a payment processing, can&apos;t be deleted.</p>
              </>
            ) : (
              <>
                <p>Erases this deleted card&apos;s record and its transaction history for good. Only the owner or the superadmin can do this.</p>
                <p>Cards with card payments can&apos;t be erased: those stay as financial records.</p>
              </>
            )
          }
          failure={recordAction === "delete" ? deleteFailure : recordAction === "wipe" ? wipeFailure : undefined}
          onSubmit={async (reason) => {
            if (recordAction === "reset-failures") return (await resetCardFailures(c.card_id, reason)).message || "Failure count reset";
            if (recordAction === "delete") return (await deleteCard(c.card_id, reason)).message || "Card deleted";
            const res = await wipeCard(c.card_id, reason, confirmId.trim());
            const removed = res.data?.transactions_removed;
            return `${res.message || "Card wiped"}${typeof removed === "number" ? ` (${formatCount(removed)} transaction${removed === 1 ? "" : "s"} removed)` : ""}`;
          }}
          onClose={() => {
            setRecordAction(null);
            setConfirmId("");
          }}
          onDone={(message) => {
            const wiped = recordAction === "wipe";
            setRecordAction(null);
            setConfirmId("");
            if (wiped) {
              router.push("/cards/list");
              return;
            }
            setNotice({ tone: "success", text: message });
            card.reload();
          }}
        >
          {recordAction === "wipe" && (
            <Field label="Type the card id to confirm" hint={<span className="font-mono">{c.card_id}</span>}>
              <input className={`${inputCls} font-mono`} value={confirmId} onChange={(e) => setConfirmId(e.target.value)} autoComplete="off" />
            </Field>
          )}
        </ReasonModal>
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

/** The issuer's raw figures, in minor units of the card currency. */
function IssuerBalanceGrid({ value, currency }: { value: IssuerBalance; currency: string }) {
  const items = ISSUER_BALANCE_FIELDS.filter((f) => value[f.key] !== undefined).map((f) => ({ label: f.label, value: formatCardMoney(fromMinor(value[f.key]), currency) }));
  return items.length ? <DetailGrid items={items} /> : <JsonBlock value={value} />;
}

function BillingAddressBlock({ value }: { value: NonNullable<CardDetail["billing_address"]> }) {
  const lines = [value.billing_address1, [value.billing_city, value.state].filter(Boolean).join(", "), [value.billing_country, value.billing_zip_code].filter(Boolean).join(" ")]
    .map((l) => (typeof l === "string" ? l.trim() : ""))
    .filter(Boolean);
  if (!lines.length) return <JsonBlock value={value} />;
  return (
    <address className="p-4 not-italic text-body-sm leading-6">
      {lines.map((l) => <span key={l} className="block">{l}</span>)}
    </address>
  );
}

function AppearanceBlock({ value }: { value: NonNullable<CardDetail["appearance"]> }) {
  const color = typeof value.color === "string" && /^#[0-9a-f]{3,8}$/i.test(value.color) ? value.color : null;
  return (
    <DetailGrid
      items={[
        { label: "Style", value: value.style || "—" },
        { label: "Background", value: value.background ? <span className="font-mono text-[12px]">{value.background}</span> : "—" },
        {
          label: "Colour",
          value: value.color ? (
            <span className="inline-flex items-center gap-2">
              {color && <span className="inline-block w-4 h-4 rounded border border-outline-variant" style={{ backgroundColor: color }} />}
              <span className="font-mono text-[12px]">{value.color}</span>
            </span>
          ) : "—",
        },
      ]}
    />
  );
}

const TXN_TONE: Record<string, "green" | "red" | "amber" | "blue"> = { CREDIT: "green", REFUND: "green", REVERSAL: "green", UNLOAD: "blue", DECLINED: "red", FEE: "amber", DEBIT: "blue" };

const txnColumns = (currency: string): Column<CardTransaction>[] => [
  { key: "type", header: "Type", render: (t) => <Tag value={t.transaction_type} tone={TXN_TONE[t.transaction_type ?? ""] ?? "blue"} /> },
  {
    key: "description",
    header: "Description",
    render: (t) => {
      const place = [t.merchant_city, t.merchant_country].filter(Boolean).join(", ");
      return (
        <div className="min-w-0 max-w-[24rem]">
          <p className="truncate">{t.description || t.merchant_name || "—"}</p>
          <p className="text-[11px] text-on-surface-variant truncate">
            {[t.merchant_name && t.merchant_name !== t.description ? t.merchant_name : null, place, t.transaction_category].filter(Boolean).join(" · ")}
          </p>
          {t.decline_reason && <p className="text-[11px] text-error truncate" title={t.decline_reason}>{t.decline_reason}</p>}
        </div>
      );
    },
  },
  { key: "amount", header: "Amount", align: "right", render: (t) => formatCardMoney(t.amount, t.currency ?? currency) },
  {
    key: "status",
    header: "Status",
    render: (t) => (
      <span className="inline-flex flex-wrap gap-1">
        {t.is_successful === false ? <Tag tone="red">Failed</Tag> : t.is_successful ? <Tag tone="green">Successful</Tag> : null}
        {t.is_settled === false ? <Tag tone="amber">Pending</Tag> : t.is_settled ? <Tag tone="grey">Settled</Tag> : null}
      </span>
    ),
  },
  { key: "when", header: "When", className: "whitespace-nowrap", render: (t) => formatDateTime(t.transaction_date ?? t.created_at) },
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
        rowKey={(t, i) => t.bridgecard_transaction_reference ?? t.client_transaction_reference ?? String(i)}
        loading={txns.loading}
        error={txns.data ? null : forbidden(txns) ? "You don't have permission to see card transactions." : txns.error}
        empty="No transactions from the issuer yet."
        onRowClick={(t) => setOpen(open === t ? null : t)}
      />
      {open && (
        <div className="border-t border-outline-variant">
          <DetailGrid
            items={[
              { label: "Issuer reference", value: <span className="font-mono text-[12px]">{open.bridgecard_transaction_reference || "—"}</span> },
              { label: "Our reference", value: <span className="font-mono text-[12px]">{open.client_transaction_reference || "—"}</span> },
              { label: "Merchant", value: open.merchant_name || "—" },
              { label: "Where", value: [open.merchant_city, open.merchant_country].filter(Boolean).join(", ") || "—" },
              { label: "Category", value: open.transaction_category || "—" },
              { label: "Decline reason", value: open.decline_reason || "—" },
              { label: "Transaction date", value: formatDateTime(open.transaction_date) },
              { label: "Received", value: formatDateTime(open.created_at) },
            ]}
          />
        </div>
      )}
      <Pager meta={txns.data} onPage={setPage} />
    </Panel>
  );
}
