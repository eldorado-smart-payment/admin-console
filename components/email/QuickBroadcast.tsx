"use client";

/**
 * Quick plain-text broadcast (email broadcast contract §4.13, POST /misc/send-broadcast-mails).
 * Test to your own inbox first; the real send emails every subscribed customer and
 * becomes an ordinary broadcast you can follow on its page.
 */
import Link from "next/link";
import { useState } from "react";
import { TestEmailModal } from "@/components/email/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, Field, Modal, btnDanger, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { errorMessage, formatCount } from "@/lib/format";
import { getBroadcastSummary, sendQuickBroadcast, sendQuickBroadcastTest } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

const MAX_SUBJECT = 200;

/** Collapses spaces the way the server does, so the length check and the duplicate guard agree. */
const cleanSubject = (s: string) => s.split(/\s+/).filter(Boolean).join(" ");

export function QuickBroadcastCard() {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [testing, setTesting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sent, setSent] = useState<{ id: number; subject: string } | null>(null);

  const s = cleanSubject(subject);
  const m = message.trim();
  const tooLong = s.length > MAX_SUBJECT;
  const ready = Boolean(s && m && !tooLong);

  return (
    <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-4 sm:p-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-lg bg-primary-fixed flex items-center justify-center shrink-0">
          <Icon name="mail" className="text-primary" />
        </div>
        <div>
          <h3 className="text-headline-md text-primary">Broadcast email</h3>
          <p className="text-body-sm text-on-surface-variant">A plain-text email to every customer who hasn&apos;t unsubscribed.</p>
        </div>
      </div>

      {sent && (
        <div className="mb-4">
          <Alert tone="success" onClose={() => setSent(null)}>
            &ldquo;{sent.subject}&rdquo; is being sent.{" "}
            <Link href={`/notifications/emails/${sent.id}`} className="font-bold underline">Follow its progress</Link>
          </Alert>
        </div>
      )}

      <div className="space-y-4">
        <Field
          label="Subject"
          hint={tooLong ? <span className="text-error">At most {MAX_SUBJECT} characters ({s.length} now)</span> : `${s.length}/${MAX_SUBJECT}`}
        >
          <input className={inputCls} placeholder="e.g. Scheduled maintenance" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field
          label="Message"
          hint={
            <>
              Starts with &ldquo;Hello {"{{name}}"},&rdquo;. A blank line starts a new paragraph. You can use{" "}
              <code>{"{{first_name}}"}</code>. HTML is shown as text. An unsubscribe link is added at the end.
            </>
          }
        >
          <textarea
            className={`${inputCls} resize-y`}
            rows={7}
            placeholder={"Transfers will be unavailable on Sunday from 1am to 3am.\n\nThank you for your patience."}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </Field>

        <div className="flex flex-col sm:flex-row gap-2">
          <button className={`${btnSecondary} justify-center sm:flex-1`} disabled={!ready} onClick={() => setTesting(true)}>
            <Icon name="science" className="text-[16px]" /> Send test
          </button>
          <button className={`${btnPrimary} justify-center sm:flex-1`} disabled={!ready} onClick={() => setConfirming(true)}>
            <Icon name="send" className="text-[16px]" /> Send to all customers
          </button>
        </div>
        <p className="text-[11px] text-outline">
          Send a test first and check it in your inbox. For designed emails with tracking before sending, use{" "}
          <Link href="/notifications/emails" className="text-secondary font-bold hover:underline">Email broadcasts</Link>.
        </p>
      </div>

      {testing && (
        <TestEmailModal
          send={async (emails) => (await sendQuickBroadcastTest({ subject: s, message: m, test_emails: emails })).data}
          onClose={() => setTesting(false)}
        />
      )}
      {confirming && (
        <ConfirmQuickSend
          subject={s}
          message={m}
          onClose={() => setConfirming(false)}
          onSent={(id) => {
            setConfirming(false);
            setSent({ id, subject: s });
            setSubject("");
            setMessage("");
          }}
        />
      )}
    </div>
  );
}

function ConfirmQuickSend({ subject, message, onClose, onSent }: {
  subject: string;
  message: string;
  onClose: () => void;
  onSent: (broadcastId: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Who it goes to, when the staff member may read the summary; otherwise just "every subscribed customer".
  const summary = useApi(() => getBroadcastSummary(1).catch(() => null), "broadcasts:summary:1");
  const audience = summary.data?.audience.subscribed ?? null;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await sendQuickBroadcast({ subject, message });
      onSent(res.data.broadcast_id);
    } catch (err) {
      setError(errorMessage(err, "Could not send the broadcast"));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Email every customer?"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnDanger} disabled={busy} onClick={submit}>
            <Icon name="send" className="text-[16px]" /> {busy ? "Starting…" : "Yes, send it now"}
          </button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <p className="text-body-sm text-on-surface-variant">
        This goes straight away to{" "}
        <b>{audience ? `${formatCount(audience)} subscribed customers` : "every customer who hasn't unsubscribed"}</b>.
        It can be cancelled while it&apos;s sending, but emails already sent can&apos;t be recalled.
      </p>
      <div className="rounded-lg border border-outline-variant p-3 text-body-sm space-y-2">
        <p><span className="text-[10px] font-bold uppercase text-outline block">Subject</span>{subject}</p>
        <p className="whitespace-pre-wrap max-h-40 overflow-y-auto">
          <span className="text-[10px] font-bold uppercase text-outline block">Message</span>
          Hello {"{{name}}"},{"\n\n"}{message}
        </p>
      </div>
    </Modal>
  );
}
