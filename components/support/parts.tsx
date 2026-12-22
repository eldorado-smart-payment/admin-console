"use client";

/** Pieces shared by the pages that replace the Django admin. */
import { useState, type ReactNode } from "react";
import { Alert, Field, Modal, btnDanger, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { REASON_MAX } from "@/lib/supportApi";

/** A message for a failed write: permission problems get a plain explanation. */
export function writeError(err: unknown, fallback: string): string {
  if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
    return err.message && err.message !== `Request failed (${err.status})` ? err.message : "You don't have permission to do this.";
  }
  return errorMessage(err, fallback);
}

/**
 * Asks for the reason the audit log keeps, then runs `onSubmit`. `ready` lets the caller hold the
 * button until its own fields are valid. `onSubmit` returns the success message.
 */
export function ReasonModal({ title, effect, children, button, danger, ready = true, minLength = 1, onSubmit, onClose, onDone, failure }: {
  title: ReactNode;
  effect?: ReactNode;
  children?: ReactNode;
  button: string;
  danger?: boolean;
  ready?: boolean;
  /** Shortest reason the endpoint accepts. */
  minLength?: number;
  onSubmit: (reason: string) => Promise<string>;
  onClose: () => void;
  onDone: (message: string) => void;
  /** Turns a failure into a message; defaults to `writeError`. */
  failure?: (err: unknown) => string;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = reason.trim();

  const submit = async () => {
    if (text.length < minLength || !ready) return;
    setBusy(true);
    setError(null);
    let message: string | null = null;
    let err: unknown = null;
    try {
      message = await onSubmit(text);
    } catch (e) {
      err = e;
    }
    setBusy(false);
    if (message !== null) onDone(message);
    else setError(failure ? failure(err) : writeError(err, `Couldn't ${button.toLowerCase()}`));
  };

  return (
    <Modal
      title={title}
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={danger ? btnDanger : btnPrimary} onClick={submit} disabled={busy || text.length < minLength || !ready}>
            {busy ? "Working…" : button}
          </button>
        </>
      }
    >
      {effect && <div className="text-body-sm text-on-surface-variant space-y-2">{effect}</div>}
      {error && <Alert tone="error">{error}</Alert>}
      {children}
      <Field label="Reason" hint={`Required, up to ${REASON_MAX} characters. Saved in the staff audit log.`}>
        <textarea className={`${inputCls} min-h-20`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={REASON_MAX} />
      </Field>
    </Modal>
  );
}

/** Asks before deleting something that needs no reason. Returns false when the staff member cancels. */
export function confirmDelete(what: string) {
  return window.confirm(`Delete ${what}? This can't be undone.`);
}
