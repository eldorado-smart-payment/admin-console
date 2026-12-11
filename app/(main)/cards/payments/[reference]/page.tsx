"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { CustomerCell, KIND_LABEL, NoAccess, TestTag, forbidden, isStuck } from "@/components/cards/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DetailGrid, Field, JsonBlock, Loading, Modal, NoticeBar, PageHeader, Panel, Tag, btnDanger, btnPrimary, btnSecondary, inputCls, type Notice,
} from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage, formatDateTime, formatMoney } from "@/lib/format";
import {
  formatCardMoney, getCardPayment, requeryCardPayment, resolveCardPayment, resolveEffect, type CardPaymentDetail,
} from "@/lib/cardsApi";
import { useApi } from "@/lib/useApi";

export default function CardPaymentPage() {
  const ref = decodeURIComponent(useParams<{ reference: string }>()?.reference ?? "");
  const payment = useApi(() => getCardPayment(ref), `card-payment:${ref}`);
  const [now] = useState(() => Date.now());
  const [notice, setNotice] = useState<Notice>(null);
  const [checking, setChecking] = useState(false);
  const [issuer, setIssuer] = useState<{ at: string; data: unknown; message: string } | null>(null);
  const [resolving, setResolving] = useState(false);
  const p = payment.data;

  if (forbidden(payment.error)) return <NoAccess what="Card payments" permission="view card payment" />;
  if (payment.error && !p) return <Alert tone="error">{payment.error}</Alert>;
  if (!p) return <Loading label="Loading payment..." />;

  const processing = p.status === "processing";

  const requery = async () => {
    setChecking(true);
    setNotice(null);
    let res: Awaited<ReturnType<typeof requeryCardPayment>> | null = null;
    let failure: unknown = null;
    try {
      res = await requeryCardPayment(p.reference);
    } catch (err) {
      failure = err;
    }
    setChecking(false);
    if (res) {
      setIssuer({ at: new Date().toISOString(), data: res.data, message: res.message });
      return;
    }
    setNotice({
      tone: "error",
      text: forbidden(failure)
        ? "You don't have permission to re-check card payments."
        : failure instanceof ApiError && failure.status === 502
          ? `The issuer couldn't be reached. ${errorMessage(failure, "")}`.trim()
          : errorMessage(failure, "Couldn't ask the issuer"),
    });
  };

  return (
    <>
      <PageHeader
        crumbs={["Cards", "Payments", p.reference]}
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            {KIND_LABEL[p.kind] ?? p.kind} <Tag value={p.status} />
            <TestTag livemode={p.livemode} />
          </span>
        }
        description={<span className="font-mono text-[12px]">{p.reference}</span>}
        actions={
          <>
            <button className={btnSecondary} onClick={requery} disabled={checking}>
              <Icon name="travel_explore" className="text-[16px]" /> {checking ? "Asking the issuer…" : "Re-check with issuer"}
            </button>
            {processing && (
              <button className={btnPrimary} onClick={() => setResolving(true)}>
                <Icon name="gavel" className="text-[16px]" /> Settle payment
              </button>
            )}
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {processing && (
        <Alert tone={isStuck(p, now) ? "error" : "warning"}>
          {isStuck(p, now) ? "This payment has been processing for over 30 minutes. " : "This payment is still processing. "}
          Re-check it with the issuer first. Settle it only once the issuer&apos;s outcome is certain: a payment can be settled once.
        </Alert>
      )}

      {issuer && <IssuerAnswer answer={issuer} kind={p.kind} />}

      <Panel title="Payment">
        <DetailGrid
          items={[
            { label: "Customer", value: <CustomerCell user={p.user} /> },
            {
              label: "Card",
              value: p.card_id ? (
                <Link href={`/cards/list/${encodeURIComponent(p.card_id)}`} className="font-mono text-[12px] text-secondary font-bold hover:underline">{p.card_id}</Link>
              ) : <span className="text-outline">No card yet</span>,
            },
            { label: "Amount", value: formatCardMoney(p.amount, p.card_currency) },
            { label: "Fee", value: formatCardMoney(p.fee, p.card_currency) },
            { label: "Exchange rate", value: p.exchange_rate ? `₦${p.exchange_rate} per ${p.card_currency === "NGN" ? "₦1" : "$1"}` : "—" },
            {
              label: "Wallet",
              value: (
                <span>
                  {formatMoney(p.wallet_total)} {p.wallet_direction === "credit" ? "credited to" : p.wallet_direction === "debit" ? "taken from" : ""} the NGN wallet
                </span>
              ),
            },
            { label: "Issuer reference", value: p.provider_reference ? <span className="font-mono text-[12px]">{p.provider_reference}</span> : "—" },
            { label: "Created", value: formatDateTime(p.created_at) },
            { label: "Updated", value: formatDateTime(p.updated_at) },
          ]}
        />
      </Panel>
      {p.quote !== undefined && p.quote !== null && (
        <Panel title="Quote">
          <JsonBlock value={p.quote} />
        </Panel>
      )}

      {resolving && (
        <ResolveModal
          payment={p}
          onClose={() => setResolving(false)}
          onDone={(message, updated) => {
            setResolving(false);
            setNotice({ tone: "success", text: message });
            if (updated) payment.setData({ ...p, ...updated });
            payment.reload();
          }}
        />
      )}
    </>
  );
}

function IssuerAnswer({ answer, kind }: { answer: { at: string; data: unknown; message: string }; kind: string }) {
  const d = (answer.data ?? {}) as Record<string, unknown>;
  const issuer = (d.issuer ?? {}) as Record<string, unknown>;
  const status = issuer.transaction_status ?? d.transaction_status;
  const note = d.note ?? issuer.note;
  const known = d.issuer_knows_card ?? d.card_found ?? d.exists ?? issuer.card_found;
  return (
    <Panel title="The issuer says" actions={<span className="text-[11px] text-outline">Asked {formatDateTime(answer.at)}. Nothing was changed.</span>}>
      <div className="p-4 space-y-2 text-body-sm">
        {answer.message && <p>{answer.message}</p>}
        {kind !== "create" && status !== undefined && (
          <p>
            Transaction status at the issuer: <Tag value={String(status)} />
          </p>
        )}
        {kind === "create" && typeof known === "boolean" && (
          <p>{known ? "The issuer knows the card it returned." : "The issuer doesn't know the card it returned."}</p>
        )}
        {typeof note === "string" && note && <Alert tone="info">{note}</Alert>}
      </div>
      <details className="border-t border-outline-variant">
        <summary className="px-4 py-2 text-[12px] font-bold text-secondary cursor-pointer">Full answer</summary>
        <JsonBlock value={answer.data} />
      </details>
    </Panel>
  );
}

function ResolveModal({ payment, onClose, onDone }: {
  payment: CardPaymentDetail;
  onClose: () => void;
  onDone: (message: string, updated: CardPaymentDetail | null) => void;
}) {
  const [outcome, setOutcome] = useState<"failed" | "succeeded" | "">("");
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState("");
  const [cardId, setCardId] = useState(payment.card_id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsCard = payment.kind === "create" && outcome === "succeeded";
  const ready = !!outcome && !!reason.trim() && confirm.trim() === payment.reference && (!needsCard || !!cardId.trim());

  const submit = async () => {
    if (!ready || !outcome) return;
    setBusy(true);
    setError(null);
    const body = { outcome, confirm: confirm.trim(), reason: reason.trim(), ...(needsCard ? { provider_card_id: cardId.trim() } : {}) };
    let res: Awaited<ReturnType<typeof resolveCardPayment>> | null = null;
    let failure: unknown = null;
    try {
      res = await resolveCardPayment(payment.reference, body);
    } catch (err) {
      failure = err;
    }
    setBusy(false);
    if (res) {
      onDone(res.message || `Payment marked ${outcome}`, res.data && typeof res.data === "object" && "reference" in res.data ? res.data : null);
      return;
    }
    const status = failure instanceof ApiError ? failure.status : 0;
    setError(
      forbidden(failure)
        ? "You don't have permission to settle card payments."
        : status === 409
          ? "This payment is already settled, so nothing was changed. Close this and refresh to see its outcome."
          : errorMessage(failure, "Couldn't settle the payment"),
    );
  };

  return (
    <Modal
      wide
      title="Settle payment"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={outcome === "failed" ? btnDanger : btnPrimary} onClick={submit} disabled={busy || !ready}>
            {busy ? "Settling…" : outcome ? `Mark ${outcome}` : "Settle"}
          </button>
        </>
      }
    >
      <Alert tone="warning">Only settle once the issuer&apos;s outcome is certain. It can&apos;t be undone, and a payment can only be settled once.</Alert>
      {error && <Alert tone="error">{error}</Alert>}
      <p className="text-body-sm">
        {KIND_LABEL[payment.kind] ?? payment.kind} of <b>{formatCardMoney(payment.amount, payment.card_currency)}</b>, wallet total <b>{formatMoney(payment.wallet_total)}</b>.
      </p>
      <div className="grid sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Outcome">
        {(["failed", "succeeded"] as const).map((o) => (
          <label key={o} className={`block p-3 rounded-lg border cursor-pointer ${outcome === o ? "border-primary ring-2 ring-secondary-container" : "border-outline-variant"}`}>
            <span className="flex items-center gap-2 font-bold">
              <input type="radio" name="outcome" checked={outcome === o} onChange={() => setOutcome(o)} />
              It {o}
            </span>
            <span className="block text-[12px] text-on-surface-variant mt-1">{resolveEffect(payment.kind, o)}</span>
          </label>
        ))}
      </div>
      {needsCard && (
        <Field label="Card id at the issuer" hint={payment.card_id ? "The id the issuer returned. Change it only if the issuer gave a different one." : "The issuer never returned a card id: enter the one it confirms."}>
          <input className={`${inputCls} font-mono`} value={cardId} onChange={(e) => setCardId(e.target.value)} placeholder="card_…" />
        </Field>
      )}
      <Field label="Reason" hint="Required. Saved in the staff audit log.">
        <textarea className={`${inputCls} min-h-16`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Issuer confirmed the funding failed" maxLength={500} />
      </Field>
      <Field label={`Type the payment reference to confirm`} hint={<span className="font-mono">{payment.reference}</span>}>
        <input className={`${inputCls} font-mono`} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" spellCheck={false} />
      </Field>
    </Modal>
  );
}
