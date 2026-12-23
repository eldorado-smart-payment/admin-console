"use client";

/** Shared pieces of the Cards section. */
import Link from "next/link";
import { useState } from "react";
import { Alert, Field, Modal, SelectField, Tag, btnDanger, btnPrimary, btnSecondary, inputCls, type Column } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage, formatDateTime, formatMoney } from "@/lib/format";
import {
  LIVEMODES, cardStatus, changeCard, formatCardMoney, fromMinor, type Card, type CardAction, type CardDetail, type CardPayment, type CardUser,
} from "@/lib/cardsApi";

/** An ApiError, or a `useApi` result, that the server refused with 401/403. */
export function forbidden(err: unknown) {
  const status = err instanceof ApiError ? err.status : err && typeof err === "object" && "status" in err ? (err as { status: unknown }).status : null;
  return status === 403 || status === 401;
}

/** A list or page the staff member's role can't see. */
export function NoAccess({ what, permission }: { what: string; permission: string }) {
  return (
    <Alert tone="info">
      {what} need{what.endsWith("s") ? "" : "s"} the <b>{permission}</b> permission. Ask a superadmin to grant it in Roles.
    </Alert>
  );
}

export function LivemodeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <SelectField label="Mode" value={value} onChange={onChange} options={LIVEMODES} placeholder="This server's mode" className="w-44" />;
}

export function TestTag({ livemode }: { livemode: boolean }) {
  return livemode ? null : <Tag tone="amber">Test</Tag>;
}

export function CardStateTag({ card }: { card: Pick<Card, "state" | "is_frozen" | "blocked_due_to_fraud" | "blocked_for_multiple_failures"> }) {
  const { deleted, blocked, frozen } = cardStatus(card);
  if (deleted) return <Tag tone="grey">Deleted</Tag>;
  if (blocked) return <Tag tone="red">Blocked</Tag>;
  if (frozen) return <Tag tone="blue">Frozen</Tag>;
  return <Tag value={card.state} />;
}

export function CustomerCell({ user }: { user: CardUser | null }) {
  if (!user) return <span className="text-outline">—</span>;
  return (
    <div className="min-w-0">
      <Link href={`/users/${user.id}`} className="font-bold text-secondary hover:underline" onClick={(e) => e.stopPropagation()}>
        {user.name || user.email || `#${user.id}`}
      </Link>
      <p className="text-[11px] text-on-surface-variant truncate">{[user.email, user.phone_number].filter(Boolean).join(" · ")}</p>
    </div>
  );
}

export const cardColumns: Column<Card>[] = [
  {
    key: "card",
    header: "Card",
    render: (c) => (
      <div>
        <p className="font-mono text-[12px] whitespace-nowrap">{c.masked_number ?? "—"}</p>
        <p className="text-[11px] text-on-surface-variant">{[c.brand, c.alias].filter(Boolean).join(" · ") || c.card_id}</p>
      </div>
    ),
  },
  { key: "user", header: "Customer", render: (c) => <CustomerCell user={c.user} /> },
  { key: "currency", header: "Currency", render: (c) => c.currency },
  { key: "limit", header: "Limit", render: (c) => c.limit_display ?? "—", align: "right", sortValue: (c) => c.limit },
  { key: "balance", header: "Balance", render: (c) => formatCardMoney(c.balance, c.currency), align: "right", sortValue: (c) => Number(c.balance) },
  { key: "state", header: "State", render: (c) => <span className="inline-flex gap-1"><CardStateTag card={c} /><TestTag livemode={c.livemode} /></span> },
  { key: "created_at", header: "Created", render: (c) => formatDateTime(c.created_at), sortValue: (c) => c.created_at },
];

export const KIND_LABEL: Record<string, string> = { create: "Card creation", fund: "Funding", unload: "Withdrawal" };

export const paymentColumns: Column<CardPayment>[] = [
  {
    key: "reference",
    header: "Payment",
    render: (p) => (
      <div>
        <p className="font-bold">{KIND_LABEL[p.kind] ?? p.kind}</p>
        <p className="font-mono text-[11px] text-on-surface-variant truncate max-w-[12rem]" title={p.reference}>{p.reference}</p>
      </div>
    ),
  },
  { key: "user", header: "Customer", render: (p) => <CustomerCell user={p.user} /> },
  { key: "amount", header: "Amount", render: (p) => formatCardMoney(p.amount, p.card_currency), align: "right", sortValue: (p) => Number(p.amount) },
  {
    key: "wallet",
    header: "Wallet (NGN)",
    align: "right",
    sortValue: (p) => Number(p.wallet_total),
    render: (p) =>
      p.status === "failed" ? (
        // A failed payment moved nothing (or was refunded).
        <span className="text-outline line-through" title="Failed: nothing moved, or it was refunded">{formatMoney(p.wallet_total)}</span>
      ) : (
        <span className={p.wallet_direction === "credit" ? "text-green-700" : ""}>
          {p.wallet_direction === "credit" ? "+" : p.wallet_direction === "debit" ? "−" : ""}
          {formatMoney(p.wallet_total)}
        </span>
      ),
  },
  { key: "status", header: "Status", render: (p) => <span className="inline-flex gap-1"><Tag value={p.status} /><TestTag livemode={p.livemode} /></span> },
  { key: "created_at", header: "Created", render: (p) => formatDateTime(p.created_at), sortValue: (p) => p.created_at },
];

/** Long enough in processing that it needs a look (the overview's threshold). */
export function isStuck(p: Pick<CardPayment, "status" | "created_at">, now: number) {
  return p.status === "processing" && now - Date.parse(p.created_at) > 30 * 60_000;
}

const ACTION_TEXT: Record<CardAction, { title: string; button: string; effect: string; danger?: boolean }> = {
  freeze: { title: "Freeze card", button: "Freeze", effect: "Freezes the card at the issuer and tells the customer. They can unfreeze it in the app." },
  unfreeze: { title: "Unfreeze card", button: "Unfreeze", effect: "Unfreezes the card at the issuer and tells the customer." },
  block: {
    title: "Block card",
    button: "Block",
    danger: true,
    effect: "Freezes the card at the issuer and marks it blocked, with your reason as the fraud reason. The customer can't unfreeze it.",
  },
  unblock: { title: "Unblock card", button: "Unblock", effect: "Clears the block and the failure count. The card stays frozen until someone unfreezes it." },
};

/** Freeze, unfreeze, block or unblock, with the reason the server requires. */
export function CardActionModal({ card, action, onClose, onDone }: {
  card: Pick<Card, "card_id" | "masked_number">;
  action: CardAction;
  onClose: () => void;
  onDone: (message: string, card: CardDetail | null) => void;
}) {
  const text = ACTION_TEXT[action];
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!reason.trim()) return;
    setBusy(true);
    setError(null);
    let res: Awaited<ReturnType<typeof changeCard>> | null = null;
    let failure: unknown = null;
    try {
      res = await changeCard(card.card_id, action, reason.trim());
    } catch (err) {
      failure = err;
    }
    setBusy(false);
    if (res) {
      onDone(res.message || `${text.button} done`, res.data && typeof res.data === "object" && "card_id" in res.data ? res.data : null);
      return;
    }
    const status = failure instanceof ApiError ? failure.status : 0;
    setError(
      forbidden(failure)
        ? "You don't have permission to change cards."
        : status === 502
          ? `The issuer refused or couldn't be reached, so nothing changed. ${errorMessage(failure, "")}`.trim()
          : errorMessage(failure, `Couldn't ${action} the card`),
    );
  };

  return (
    <Modal
      title={`${text.title} ${card.masked_number ?? card.card_id}`}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={text.danger ? btnDanger : btnPrimary} onClick={submit} disabled={busy || !reason.trim()}>
            {busy ? "Working…" : text.button}
          </button>
        </>
      }
    >
      <p className="text-body-sm text-on-surface-variant">{text.effect}</p>
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Reason" hint="Required. Saved in the staff audit log.">
        <textarea className={`${inputCls} min-h-20`} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus maxLength={500} />
      </Field>
    </Modal>
  );
}

/** Why the issuer or the server refused to delete a card, in plain words. */
export function deleteFailure(err: unknown): string {
  if (err instanceof ApiError && err.status === 409) {
    const errors = err.body?.errors as Record<string, unknown> | undefined;
    if (errors && typeof errors === "object" && "available_balance" in errors) {
      // The issuer's raw figure, in minor units of the card currency.
      const held = formatCardMoney(fromMinor(errors.available_balance), typeof errors.card_currency === "string" ? errors.card_currency : null);
      return `The card still holds ${held}. Ask the customer to withdraw it in the app, then delete the card.`;
    }
    if (/processing/i.test(err.message)) return "A card payment is still processing. Settle it first (see the card's payments), then try again.";
    return err.message || "The card can't be deleted in its current state.";
  }
  if (err instanceof ApiError && err.status === 502) return `The issuer refused or couldn't be reached, so nothing changed. ${err.message}`.trim();
  if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return "You don't have permission to delete cards (cards.delete_card).";
  return errorMessage(err, "Couldn't delete the card");
}

/** Why erasing a deleted card was refused. */
export function wipeFailure(err: unknown): string {
  if (err instanceof ApiError && err.status === 409) return err.message || "Only a deleted card with no card payments can be erased.";
  if (err instanceof ApiError && err.status === 400) return err.message || "Type the card id to confirm.";
  if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return "Only the owner or the superadmin can erase a card.";
  return errorMessage(err, "Couldn't erase the card");
}
