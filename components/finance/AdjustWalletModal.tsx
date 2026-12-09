"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, Field, Modal, Tag, btnDanger, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage, formatMoney } from "@/lib/format";
import { adjustWallet, type WalletAdjustment } from "@/lib/staffApi";

function newIdempotencyKey(): string {
  // randomUUID only exists in secure contexts (HTTPS or localhost).
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

type Outcome =
  | { kind: "completed" | "accepted" | "duplicate" | "failed"; message: string; adjustment: WalletAdjustment }
  | { kind: "uncertain"; message: string };

/**
 * POST wallet-adjustments/credit|debit (§11.1).
 *
 * One idempotency key per opened modal = one adjustment. It is reused on every
 * retry, so a retry after a timeout can never move money twice. Once a request
 * may have reached the server, the fields are locked: changing the amount and
 * resending would need a new adjustment (close and open the form again).
 */
export function AdjustWalletModal({ onClose, onDone, initialAccount = "" }: {
  onClose: () => void;
  onDone: () => void;
  initialAccount?: string;
}) {
  const [key] = useState(newIdempotencyKey);
  const [type, setType] = useState<"credit" | "debit">("credit");
  const [account, setAccount] = useState(initialAccount);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [updateLedger, setUpdateLedger] = useState<boolean | null>(null);

  const [step, setStep] = useState<"form" | "confirm" | "result">("form");
  const [sending, setSending] = useState(false);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const amountNum = Number(amount);
  const problems: string[] = [];
  if (!/^\d{6,20}$/.test(account.trim())) problems.push("Account number must be 6–20 digits.");
  if (!(amountNum > 0) || !/^\d+(\.\d{1,2})?$/.test(amount.trim())) problems.push("Amount must be greater than 0 with at most 2 decimal places.");
  if (reason.trim().length < 10 || reason.trim().length > 2000) problems.push("Reason must be 10–2000 characters.");
  if (updateLedger === null) problems.push("Choose whether to update the customer's in-app ledger.");

  const send = async () => {
    if (updateLedger === null) return;
    setSending(true);
    setError(null);
    try {
      const res = await adjustWallet(type, {
        account_number: account.trim(),
        amount: Math.round(amountNum * 100) / 100,
        reason: reason.trim(),
        update_ledger: updateLedger,
        idempotency_key: key,
      });
      const kind = res.status === 201 ? "completed" : res.status === 202 ? "accepted" : "duplicate";
      setOutcome({ kind, message: res.message, adjustment: res.adjustment });
      setStep("result");
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.status === 502 && err.body?.errors && typeof err.body.errors === "object") {
        setOutcome({ kind: "failed", message: err.message, adjustment: err.body.errors as WalletAdjustment });
        setStep("result");
        onDone();
      } else if (err instanceof ApiError && (err.status === 400 || err.status === 403)) {
        // Refused before anything was recorded; the user can correct and resend.
        setError(err.message);
        setStep("form");
      } else {
        // Timeout, network failure or unexpected 5xx: the adjustment may exist.
        setLocked(true);
        setOutcome({ kind: "uncertain", message: errorMessage(err, "No response from the server") });
      }
    }
    setSending(false);
  };

  const verb = type === "credit" ? "Credit" : "Debit";

  if (step === "result" && outcome && outcome.kind !== "uncertain") {
    const a = outcome.adjustment;
    return (
      <Modal title="Wallet adjustment" onClose={onClose} footer={<button className={btnPrimary} onClick={onClose}>Done</button>}>
        {outcome.kind === "completed" && <Alert tone="success">9PSB confirmed the {a.type}. {a.update_ledger ? (a.ledger_updated ? "The in-app ledger was updated." : "The ledger post failed; requery to retry it.") : ""}</Alert>}
        {outcome.kind === "accepted" && (
          <Alert tone="warning">
            9PSB accepted the request but hasn&apos;t confirmed it (status <b>{a.status}</b>). <b>Do not resend.</b> Open the adjustment and use Requery to check it.
          </Alert>
        )}
        {outcome.kind === "duplicate" && <Alert tone="info">This adjustment was already submitted. Showing the original.</Alert>}
        {outcome.kind === "failed" && <Alert tone="error">9PSB rejected the adjustment: {outcome.message}</Alert>}
        <div className="flex items-center justify-between text-body-sm">
          <span>
            {a.type} of <b>{formatMoney(a.amount)}</b> to <span className="font-mono">{a.account_number}</span>
          </span>
          <Tag value={a.status} />
        </div>
        <p className="text-body-sm">
          Transaction ID <span className="font-mono">{a.transaction_id}</span> ·{" "}
          <Link href={`/finance/adjustments/${a.id}`} className="text-secondary font-bold hover:underline">Open adjustment #{a.id}</Link>
        </p>
      </Modal>
    );
  }

  if (step === "confirm" || locked) {
    return (
      <Modal
        title={`Confirm wallet ${type}`}
        onClose={onClose}
        footer={
          <>
            {!locked && <button className={btnSecondary} disabled={sending} onClick={() => setStep("form")}>Back</button>}
            {locked && <button className={btnSecondary} disabled={sending} onClick={onClose}>Close</button>}
            <button className={type === "debit" ? btnDanger : btnPrimary} disabled={sending} onClick={send}>
              {sending ? "Sending to 9PSB…" : locked ? "Retry (same request)" : `${verb} ${formatMoney(amountNum)}`}
            </button>
          </>
        }
      >
        {error && <Alert tone="error">{error}</Alert>}
        {outcome?.kind === "uncertain" && (
          <Alert tone="warning">
            We don&apos;t know whether this went through ({outcome.message}). Retrying is safe: it reuses the same idempotency key, so 9PSB is called at most once.
            You can also check the adjustments list before retrying.
          </Alert>
        )}
        <Alert tone={type === "debit" ? "error" : "warning"}>
          This moves real money through 9PSB{type === "credit" ? " from our float to the customer's wallet" : " from the customer's wallet to our float"}.
        </Alert>
        <dl className="grid grid-cols-2 gap-3 text-body-sm">
          <div><dt className="text-[10px] font-bold text-outline uppercase">Type</dt><dd><Tag value={type} /></dd></div>
          <div><dt className="text-[10px] font-bold text-outline uppercase">Amount</dt><dd className="font-bold">{formatMoney(amountNum)}</dd></div>
          <div><dt className="text-[10px] font-bold text-outline uppercase">Account</dt><dd className="font-mono">{account.trim()}</dd></div>
          <div>
            <dt className="text-[10px] font-bold text-outline uppercase">In-app ledger</dt>
            <dd>{updateLedger ? "Also post to the customer's ledger" : "9PSB wallet only"}</dd>
          </div>
          <div className="col-span-2"><dt className="text-[10px] font-bold text-outline uppercase">Reason</dt><dd className="whitespace-pre-wrap">{reason.trim()}</dd></div>
        </dl>
        {type === "credit" && (
          <p className="text-[11px] text-outline">9PSB&apos;s credit includes our standard merchant fee split, so the fee also moves to our fee account.</p>
        )}
      </Modal>
    );
  }

  return (
    <Modal
      title="New wallet adjustment"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={problems.length > 0} onClick={() => setStep("confirm")}>Review</button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Type">
        <div className="flex gap-4">
          {(["credit", "debit"] as const).map((t) => (
            <label key={t} className="flex items-center gap-1.5 text-body-sm">
              <input type="radio" name="adj-type" checked={type === t} onChange={() => setType(t)} />
              {t === "credit" ? "Credit (our float → customer wallet)" : "Debit (customer wallet → our float)"}
            </label>
          ))}
        </div>
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="9PSB account number">
          <input className={inputCls} inputMode="numeric" value={account} onChange={(e) => setAccount(e.target.value)} />
        </Field>
        <Field label="Amount (₦)">
          <input className={inputCls} inputMode="decimal" value={amount} placeholder="250.00" onChange={(e) => setAmount(e.target.value)} />
        </Field>
      </div>
      <Field label="Reason" hint={`${reason.trim().length}/2000 · stored on the record and in the audit log`}>
        <textarea className={`${inputCls} min-h-20`} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <Field label="Update in-app ledger? (required)">
        <div className="space-y-1">
          <label className="flex items-start gap-1.5 text-body-sm">
            <input type="radio" name="adj-ledger" className="mt-1" checked={updateLedger === true} onChange={() => setUpdateLedger(true)} />
            <span>Yes — also post the amount to the customer&apos;s in-app ledger once 9PSB confirms. The account must belong to a customer{type === "debit" ? ", and their in-app balance must cover the amount" : ""}.</span>
          </label>
          <label className="flex items-start gap-1.5 text-body-sm">
            <input type="radio" name="adj-ledger" className="mt-1" checked={updateLedger === false} onChange={() => setUpdateLedger(false)} />
            <span>No — adjust only the 9PSB wallet (e.g. to correct the provider side when our ledger is already right).</span>
          </label>
        </div>
      </Field>
      {problems.length > 0 && (account || amount || reason) && (
        <ul className="text-[12px] text-outline list-disc pl-5">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
    </Modal>
  );
}
