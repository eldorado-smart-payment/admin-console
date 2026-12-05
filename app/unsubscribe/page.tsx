"use client";

/**
 * Public unsubscribe page (email broadcast contract §5). Linked from every
 * broadcast as `/unsubscribe?token=…`. No login.
 *
 * It never unsubscribes on load: mail scanners and link previews open links
 * automatically, so the customer must press the button.
 */
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { formatDateTime } from "@/lib/format";
import { UnsubscribeError, getSubscription, resubscribe, unsubscribe, type Subscription } from "@/lib/unsubscribeApi";

export default function UnsubscribePage() {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-background px-4 py-10">
      <main className="w-full max-w-md">
        <div className="flex items-center justify-center gap-2 mb-6">
          <img src="https://eldorado-s3.s3.eu-north-1.amazonaws.com/LOGO-png.png" alt="" className="h-9 w-auto" />
          <span className="text-headline-md font-bold text-primary">ES Payment</span>
        </div>
        <div className="bg-white rounded-xl border border-outline-variant shadow-sm p-6 sm:p-8">
          <Suspense fallback={<Status icon="hourglass_empty" title="Loading…" />}>
            <Unsubscribe />
          </Suspense>
        </div>
        <p className="mt-6 text-center text-[12px] text-outline">
          Receipts, security codes and other account emails are not affected.
        </p>
      </main>
    </div>
  );
}

type State =
  | { kind: "loading" }
  | { kind: "invalid"; message: string }
  | { kind: "error"; message: string; sub: Subscription | null }
  | { kind: "ready"; sub: Subscription };

function Unsubscribe() {
  const token = useSearchParams()?.get("token") ?? "";
  const [state, setState] = useState<State>(token ? { kind: "loading" } : { kind: "invalid", message: "This link isn't valid." });
  const [busy, setBusy] = useState(false);
  const [justChanged, setJustChanged] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    getSubscription(token)
      .then((sub) => !cancelled && setState({ kind: "ready", sub }))
      .catch((err: UnsubscribeError) => {
        if (cancelled) return;
        setState(err.status === 404 ? { kind: "invalid", message: err.message } : { kind: "error", message: err.message, sub: null });
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const change = async (fn: typeof unsubscribe) => {
    const current = state.kind === "ready" || state.kind === "error" ? state.sub : null;
    setBusy(true);
    try {
      const sub = await fn(token);
      setState({ kind: "ready", sub });
      setJustChanged(true);
    } catch (err) {
      const e = err as UnsubscribeError;
      setState(e.status === 404 ? { kind: "invalid", message: e.message } : { kind: "error", message: e.message, sub: current });
    } finally {
      setBusy(false);
    }
  };

  if (state.kind === "loading") return <Status icon="hourglass_empty" title="Loading…" />;
  if (state.kind === "invalid") return <Status icon="link_off" title="This link isn't valid" text={state.message} tone="error" />;

  const sub = state.sub;
  const error = state.kind === "error" ? state.message : null;
  const btn =
    "w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg font-bold text-body-sm transition-opacity disabled:opacity-50";

  if (!sub) {
    return (
      <div className="space-y-4">
        <Status icon="cloud_off" title="Something went wrong" text={error ?? undefined} tone="error" />
        <button className={`${btn} border border-outline-variant`} onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {sub.subscribed ? (
        <Status
          icon={justChanged ? "mark_email_read" : "mail"}
          title={justChanged ? "You're subscribed again" : "Unsubscribe from offers?"}
          text={
            justChanged
              ? `We'll send offers and news to ${sub.email} again.`
              : `You'll stop getting offers and news at ${sub.email}.`
          }
          tone={justChanged ? "success" : undefined}
        />
      ) : (
        <Status
          icon="unsubscribe"
          title="You're unsubscribed"
          text={`We won't send offers and news to ${sub.email}${sub.unsubscribed_at ? ` (since ${formatDateTime(sub.unsubscribed_at)})` : ""}.`}
          tone="success"
        />
      )}

      {error && <p role="alert" className="text-body-sm text-error text-center">{error}</p>}

      {sub.subscribed ? (
        !justChanged && (
          <button className={`${btn} bg-primary text-on-primary`} disabled={busy} onClick={() => change(unsubscribe)}>
            {busy ? "Unsubscribing…" : "Unsubscribe"}
          </button>
        )
      ) : (
        <div className="space-y-2">
          <p className="text-body-sm text-on-surface-variant text-center">Changed your mind?</p>
          <button className={`${btn} border border-outline-variant text-primary`} disabled={busy} onClick={() => change(resubscribe)}>
            {busy ? "Subscribing…" : "Subscribe again"}
          </button>
        </div>
      )}
    </div>
  );
}

function Status({ icon, title, text, tone }: { icon: string; title: string; text?: string; tone?: "success" | "error" }) {
  const color = tone === "success" ? "text-green-700 bg-green-50" : tone === "error" ? "text-error bg-error-container" : "text-primary bg-surface-container-low";
  return (
    <div className="text-center space-y-3">
      <div className={`mx-auto w-14 h-14 rounded-full flex items-center justify-center ${color}`}>
        <Icon name={icon} className="text-[28px]" />
      </div>
      <h1 className="text-headline-md font-bold text-on-surface">{title}</h1>
      {text && <p className="text-body-md text-on-surface-variant break-words">{text}</p>}
    </div>
  );
}
