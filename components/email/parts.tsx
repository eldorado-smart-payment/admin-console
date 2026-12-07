"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { Alert, Field, Modal, btnDanger, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage, formatCount } from "@/lib/format";
import { sendBroadcast, sendBroadcastTest, type Broadcast, type BroadcastPreview, type TestSendResults } from "@/lib/staffApi";

/** Gmail clips emails over 102 KB behind "View entire message". */
export const GMAIL_CLIP_BYTES = 102 * 1024;

export function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "—";
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${sec}s`;
  return `${sec}s`;
}

export function ProgressBar({ sent, failed, total, className = "" }: {
  sent: number;
  failed: number;
  total: number;
  className?: string;
}) {
  const pct = (n: number) => (total > 0 ? Math.min(100, (n / total) * 100) : 0);
  return (
    <div
      className={`h-2 w-full rounded-full bg-surface-container-high overflow-hidden flex ${className}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={sent + failed}
    >
      <div className="bg-green-600 h-full" style={{ width: `${pct(sent)}%` }} />
      <div className="bg-error h-full" style={{ width: `${pct(failed)}%` }} />
    </div>
  );
}

/**
 * The server's cleaned HTML in a sandboxed iframe (no scripts, ever), at a
 * desktop (600 px) or mobile (375 px) width, with the plain-text version and
 * the server's warnings beside it.
 */
export function PreviewPane({ preview }: { preview: BroadcastPreview }) {
  const [width, setWidth] = useState<"desktop" | "mobile">("desktop");
  const [view, setView] = useState<"html" | "text">("html");
  const tooBig = preview.size_bytes > GMAIL_CLIP_BYTES;

  const toggle = (active: boolean) =>
    `px-3 py-1.5 text-label-md font-bold rounded-md ${active ? "bg-primary text-on-primary" : "text-on-surface-variant hover:bg-surface-container"}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div className="flex gap-1 p-1 bg-surface-container-low rounded-lg">
          <button className={toggle(view === "html")} onClick={() => setView("html")}>Email</button>
          <button className={toggle(view === "text")} onClick={() => setView("text")}>Plain text</button>
        </div>
        {view === "html" && (
          <div className="flex gap-1 p-1 bg-surface-container-low rounded-lg">
            <button className={toggle(width === "desktop")} onClick={() => setWidth("desktop")} aria-label="Desktop width">
              <Icon name="desktop_windows" className="text-[16px]" />
            </button>
            <button className={toggle(width === "mobile")} onClick={() => setWidth("mobile")} aria-label="Mobile width">
              <Icon name="smartphone" className="text-[16px]" />
            </button>
          </div>
        )}
        <p className={`text-[12px] ${tooBig ? "text-error font-bold" : "text-outline"}`}>
          {formatBytes(preview.size_bytes)}
          {tooBig ? " · over Gmail's 102 KB limit" : ""}
        </p>
      </div>

      <div className="rounded-lg border border-outline-variant bg-surface-container-low p-2 sm:p-3">
        <p className="text-body-sm mb-2 break-words">
          <span className="text-outline">Subject:</span> <b>{preview.subject || "—"}</b>
        </p>
        {view === "html" ? (
          <div className="overflow-x-auto">
            <iframe
              title="Email preview"
              sandbox=""
              srcDoc={preview.html}
              className="block mx-auto bg-white border border-outline-variant rounded h-[60dvh] min-h-[420px] transition-[width]"
              style={{ width: width === "desktop" ? 600 : 375, maxWidth: width === "desktop" ? "100%" : undefined }}
            />
          </div>
        ) : (
          <pre className="bg-white p-3 rounded border border-outline-variant text-[12px] whitespace-pre-wrap break-words max-h-[60dvh] overflow-auto">
            {preview.text || "(empty)"}
          </pre>
        )}
      </div>

      {preview.warnings.length > 0 ? (
        <Alert tone="warning">
          <p className="font-bold mb-1">Check before sending</p>
          <ul className="list-disc pl-4 space-y-0.5">
            {preview.warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </Alert>
      ) : (
        <Alert tone="success">No problems found.</Alert>
      )}
      <p className="text-[11px] text-outline">
        Placeholders you can use: {preview.placeholders.map((p) => <code key={p} className="mr-1.5">{p}</code>)}
        The preview fills them in with your details.
      </p>
    </div>
  );
}

/** Lower-cased and de-duplicated, as the server does, so the 5-address limit counts the same. */
export function parseTestEmails(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
}

/**
 * A test send: up to 5 addresses, or the signed-in staff member's own.
 * POST {id}/test/ by default; pass `send` for another endpoint (e.g. the quick broadcast).
 */
export function TestEmailModal({ id, send, beforeSend, onClose, note }: {
  id?: number;
  send?: (emails: string[]) => Promise<TestSendResults>;
  /** Saves pending edits first, so the test matches what's on screen. */
  beforeSend?: () => Promise<void>;
  onClose: () => void;
  note?: ReactNode;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<{ email: string; sent: boolean; error?: string }[] | null>(null);

  const emails = parseTestEmails(text);
  const invalid = emails.filter((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  const problem = emails.length > 5 ? "At most 5 addresses" : invalid.length ? `Not an email address: ${invalid.join(", ")}` : null;

  const submit = async () => {
    setBusy(true);
    setError(null);
    setResults(null);
    try {
      await beforeSend?.();
      const res = send ? await send(emails) : (await sendBroadcastTest(id as number, emails)).data;
      setResults(res.results);
    } catch (err) {
      setError(errorMessage(err, "Could not send the test"));
      // 502: errors.results has the reason per address.
      const per = err instanceof ApiError ? (err.body?.errors as { results?: typeof results } | undefined)?.results : null;
      if (Array.isArray(per)) setResults(per);
      // 400: errors.test_emails lists the addresses the server rejected.
      const bad = err instanceof ApiError ? (err.body?.errors as { test_emails?: unknown } | undefined)?.test_emails : null;
      if (Array.isArray(bad) && bad.length) setError(`Not accepted: ${bad.join(", ")}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Send a test email"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Close</button>
          <button className={btnPrimary} disabled={busy || Boolean(problem)} onClick={submit}>
            <Icon name="send" className="text-[16px]" /> {busy ? "Sending…" : "Send test"}
          </button>
        </>
      }
    >
      <p className="text-body-sm text-on-surface-variant">
        The subject starts with <b>[TEST]</b>, and placeholders use your details. No customer gets it, and it isn&apos;t counted in the stats.
      </p>
      {note}
      <Field
        label="Send to (optional)"
        hint={problem ? <span className="text-error">{problem}</span> : "Up to 5 addresses, separated by commas. Leave empty to send it to yourself."}
      >
        <input className={inputCls} type="text" inputMode="email" autoCapitalize="off" value={text} onChange={(e) => setText(e.target.value)} placeholder="you@eldoradosp.com" />
      </Field>
      {error && <Alert tone="error">{error}</Alert>}
      {results && (
        <ul className="text-body-sm space-y-1">
          {results.map((r) => (
            <li key={r.email} className="flex items-start gap-2">
              <Icon name={r.sent ? "check_circle" : "error"} className={`text-[18px] ${r.sent ? "text-green-700" : "text-error"}`} />
              <span className="break-all">
                {r.email}
                {!r.sent && r.error ? <span className="text-error">: {r.error}</span> : r.sent ? " sent" : " not sent"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

/** POST {id}/send/: the sender must type the subject exactly. */
export function SendBroadcastModal({ broadcast, audience, warnings, onClose, onSent }: {
  broadcast: Pick<Broadcast, "id" | "subject">;
  /** Subscribed customers, from the summary, when known. */
  audience?: number | null;
  warnings?: string[];
  onClose: () => void;
  onSent: (b: Broadcast) => void;
}) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = typed === broadcast.subject;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await sendBroadcast(broadcast.id, typed);
      onSent(res.data);
    } catch (err) {
      setError(errorMessage(err, "Could not send the broadcast"));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Send to every customer"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnDanger} disabled={busy || !matches} onClick={submit}>
            <Icon name="send" className="text-[16px]" /> {busy ? "Sending…" : "Send now"}
          </button>
        </>
      }
    >
      <Alert tone="warning">
        This goes to every active customer who hasn&apos;t unsubscribed
        {audience != null ? <> (<b>{formatCount(audience)}</b> right now)</> : null}. A broadcast is sent once and can&apos;t be
        edited afterwards. Emails go out at about 10 per second.
      </Alert>
      {warnings && warnings.length > 0 && (
        <Alert tone="info">
          <p className="font-bold">The preview flagged {warnings.length} thing{warnings.length === 1 ? "" : "s"}:</p>
          <ul className="list-disc pl-4">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Type the subject to confirm" hint={<span className="break-words">Subject: <b>{broadcast.subject}</b></span>}>
        <input className={inputCls} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" onPaste={(e) => e.preventDefault()} />
      </Field>
    </Modal>
  );
}

type Point = { at: string; sent: number; opened: number; clicked: number };

/** Fill the minutes or hours with no activity with zeros, as the contract asks. */
export function fillTimeline(points: Point[], interval: "minute" | "hour"): Point[] {
  if (points.length < 2) return points;
  const step = interval === "minute" ? 60_000 : 3_600_000;
  const byTime = new Map(points.map((p) => [new Date(p.at).getTime(), p]));
  const start = new Date(points[0].at).getTime();
  const end = new Date(points[points.length - 1].at).getTime();
  const out: Point[] = [];
  for (let t = start; t <= end && out.length < 2000; t += step) {
    out.push(byTime.get(t) ?? { at: new Date(t).toISOString(), sent: 0, opened: 0, clicked: 0 });
  }
  return out;
}

/** A small bar chart: sent per interval, with first opens and clicks. */
export function TimelineChart({ points, interval }: { points: Point[]; interval: "minute" | "hour" }) {
  const filled = fillTimeline(points, interval);
  if (filled.length === 0) return <p className="p-6 text-center text-body-sm text-on-surface-variant">Nothing sent yet.</p>;
  const max = Math.max(1, ...filled.map((p) => Math.max(p.sent, p.opened, p.clicked)));
  const label = (at: string) =>
    new Date(at).toLocaleString(undefined, interval === "minute" ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", hour: "2-digit" });
  const series = [
    { key: "sent" as const, cls: "bg-primary", name: "Sent" },
    { key: "opened" as const, cls: "bg-secondary", name: "First opens" },
    { key: "clicked" as const, cls: "bg-green-600", name: "First clicks" },
  ];
  return (
    <div className="p-4 space-y-2">
      <div className="flex flex-wrap gap-4 text-[11px] text-on-surface-variant">
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5"><span className={`w-2.5 h-2.5 rounded-sm ${s.cls}`} />{s.name}</span>
        ))}
        <span className="ml-auto text-outline">Peak {formatCount(max)} per {interval}</span>
      </div>
      <div className="overflow-x-auto">
        <div className="flex items-end gap-px h-40" style={{ minWidth: Math.max(filled.length * 6, 240) }}>
          {filled.map((p) => (
            <div
              key={p.at}
              className="flex-1 h-full flex items-end gap-px min-w-[4px]"
              title={`${label(p.at)}: ${p.sent} sent, ${p.opened} opened, ${p.clicked} clicked`}
            >
              {series.map((s) => (
                <div key={s.key} className={`flex-1 ${s.cls} rounded-t-sm`} style={{ height: `${(p[s.key] / max) * 100}%` }} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="flex justify-between text-[10px] text-outline">
        <span>{label(filled[0].at)}</span>
        <span>{label(filled[filled.length - 1].at)}</span>
      </div>
    </div>
  );
}
