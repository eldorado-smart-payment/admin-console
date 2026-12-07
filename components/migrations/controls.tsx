"use client";

/** The migration switches and the old-app upgrade notices. Both need the bulk migration permission. */
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Alert, Modal, Panel, btnDanger, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { errorMessage, formatCount, formatMoney } from "@/lib/format";
import { sendUpgradeNotices, updateMigrationSettings, type MigrationSettings } from "@/lib/staffApi";

type Key = "enabled" | "on_login";

const SWITCHES: Record<Key, { title: string; text: string; on: string; off: string }> = {
  enabled: {
    title: "Migrations enabled",
    text: "Master switch. When off, nothing migrates: not staff, batch runs or sign-ins.",
    on: "Migrations can start: from this dashboard, from batch runs, and (if the next switch is on) when customers sign in. Start with one test customer.",
    off: "No new migrations will start, and any running batch run pauses. Customers already migrated are not affected.",
  },
  on_login: {
    title: "Migrate on sign-in",
    text: "When a customer signs in on the new app (v2), they're migrated in the background. Needs the master switch.",
    on: "Every customer who signs in on the new app (v2) will be migrated in the background. Turn this on only after a test customer and a small batch went well.",
    off: "Customers will no longer be migrated when they sign in. Batch runs and staff migrations are unaffected.",
  },
};

export function SwitchesPanel({ settings, onChange }: { settings: MigrationSettings; onChange: (s: MigrationSettings) => void }) {
  const [pending, setPending] = useState<{ key: Key; value: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = async () => {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await updateMigrationSettings({ [pending.key]: pending.value }));
      setPending(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Switches">
      <ul className="divide-y divide-outline-variant">
        {(Object.keys(SWITCHES) as Key[]).map((key) => {
          const on = settings[key];
          const blocked = key === "on_login" && !settings.enabled;
          return (
            <li key={key} className="px-4 py-3 flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-body-sm font-bold text-primary flex items-center gap-2">
                  {SWITCHES[key].title}
                  {blocked && on && <span className="text-[11px] font-normal text-[#7a5900]">(on, but has no effect while migrations are disabled)</span>}
                </p>
                <p className="text-[12px] text-on-surface-variant">{SWITCHES[key].text}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={SWITCHES[key].title}
                onClick={() => {
                  setError(null);
                  setPending({ key, value: !on });
                }}
                className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${on ? "bg-[#2E7D32]" : "bg-outline-variant"}`}
              >
                <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
              </button>
            </li>
          );
        })}
        <li className="px-4 py-3 grid grid-cols-2 gap-3 text-[12px]">
          <div>
            <p className="text-outline">Balance tolerance</p>
            <p className="font-bold tabular-nums">{formatMoney(settings.balance_tolerance)}</p>
          </div>
          <div>
            <p className="text-outline">Active within</p>
            <p className="font-bold tabular-nums">{formatCount(settings.active_days)} days</p>
          </div>
          <p className="col-span-2 text-[11px] text-outline">
            A bigger wallet/ledger difference holds the customer for review. Change these on the{" "}
            <Link href="/config" className="text-secondary font-bold hover:underline">Configuration</Link> page.
          </p>
        </li>
      </ul>
      {pending && (
        <Modal
          title={`Turn ${pending.value ? "on" : "off"} “${SWITCHES[pending.key].title}”?`}
          onClose={() => setPending(null)}
          footer={
            <>
              <button className={btnSecondary} onClick={() => setPending(null)}>Cancel</button>
              <button className={pending.value ? btnPrimary : btnDanger} disabled={busy} onClick={apply}>
                {busy ? "Saving…" : `Turn ${pending.value ? "on" : "off"}`}
              </button>
            </>
          }
        >
          <p className="text-body-sm">{pending.value ? SWITCHES[pending.key].on : SWITCHES[pending.key].off}</p>
          {pending.key === "on_login" && pending.value && !settings.enabled && (
            <Alert tone="warning">Migrations are disabled, so this has no effect until the master switch is on.</Alert>
          )}
          {error && <Alert tone="error">{error}</Alert>}
        </Modal>
      )}
    </Panel>
  );
}

/** Ask customers who only use the old app (v1) to update. Count first with a dry run, then send. */
export function UpgradeNoticesPanel({ v1Count }: { v1Count: number | null }) {
  const [channels, setChannels] = useState<("email" | "push")[]>(["email", "push"]);
  const [limit, setLimit] = useState("1000");
  const [busy, setBusy] = useState<"dry" | "send" | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const body = () => ({ channels, limit: limit ? Number(limit) : undefined });
  const toggle = (c: "email" | "push") => {
    setPreview(null);
    setChannels((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));
  };

  const dry = async () => {
    setBusy("dry");
    setResult(null);
    try {
      const res = await sendUpgradeNotices({ ...body(), dry_run: true });
      setPreview(res.data.customers);
    } catch (err) {
      setResult({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  };
  const send = async () => {
    setBusy("send");
    try {
      const res = await sendUpgradeNotices(body());
      setConfirm(false);
      setPreview(null);
      setResult({ tone: "success", text: res.message || `Queued notices for ${formatCount(res.data.customers)} customers.` });
    } catch (err) {
      setConfirm(false);
      setResult({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Panel title="Old app: ask customers to update">
      <div className="p-4 space-y-3">
        <p className="text-[12px] text-on-surface-variant">
          Customers who only use the old app (v1){v1Count !== null ? <> (<b>{formatCount(v1Count)}</b> not migrated)</> : null} can&apos;t send money after they&apos;re migrated until they update. Each customer gets at most one notice a day.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <fieldset className="flex gap-3">
            <legend className="sr-only">Channels</legend>
            {(["email", "push"] as const).map((c) => (
              <label key={c} className="inline-flex items-center gap-1.5 text-body-sm">
                <input type="checkbox" checked={channels.includes(c)} onChange={() => toggle(c)} /> {c === "email" ? "Email" : "Push"}
              </label>
            ))}
          </fieldset>
          <label className="block">
            <span className="block text-[10px] font-bold text-outline uppercase mb-1">Up to</span>
            <input
              className={`${inputCls} w-28`}
              inputMode="numeric"
              value={limit}
              onChange={(e) => {
                setPreview(null);
                setLimit(e.target.value.replace(/\D/g, ""));
              }}
              placeholder="All"
            />
          </label>
          <button className={btnSecondary} disabled={!!busy || channels.length === 0} onClick={dry}>
            <Icon name="groups" className="text-[16px]" /> {busy === "dry" ? "Counting…" : "Count recipients"}
          </button>
          <button className={btnPrimary} disabled={!!busy || channels.length === 0 || preview === null || preview === 0} onClick={() => setConfirm(true)}>
            <Icon name="send" className="text-[16px]" /> Send
          </button>
        </div>
        {preview !== null && (
          <p className="text-body-sm">
            {preview === 0 ? "Nobody to notify right now (everyone was notified today, or no one qualifies)." : <>Would notify <b>{formatCount(preview)}</b> customers by {channels.join(" and ")}.</>}
          </p>
        )}
        {result && <Alert tone={result.tone} onClose={() => setResult(null)}>{result.text}</Alert>}
      </div>
      {confirm && preview !== null && (
        <Modal
          title="Send upgrade notices?"
          onClose={() => setConfirm(false)}
          footer={
            <>
              <button className={btnSecondary} onClick={() => setConfirm(false)}>Cancel</button>
              <button className={btnPrimary} disabled={busy === "send"} onClick={send}>{busy === "send" ? "Queuing…" : `Send to ${formatCount(preview)}`}</button>
            </>
          }
        >
          <p className="text-body-sm">
            {formatCount(preview)} customers will get a {channels.join(" and ")} asking them to update the Eldorado app. This reaches real customers.
          </p>
        </Modal>
      )}
    </Panel>
  );
}
