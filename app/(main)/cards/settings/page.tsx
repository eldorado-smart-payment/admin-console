"use client";

import Link from "next/link";
import { useState } from "react";
import { fieldErrors } from "@/components/ads/parts";
import { NoAccess, forbidden } from "@/components/cards/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, Loading, Modal, NoticeBar, PageHeader, Panel, Tag, btnPrimary, btnSecondary, inputCls, type Notice } from "@/components/ui/kit";
import { errorMessage } from "@/lib/format";
import { SETTING_GROUPS, getCardSettings, settingGroup, updateCardSettings, type CardSetting } from "@/lib/cardsApi";
import { useApi } from "@/lib/useApi";

/** "CARD_USD_DEPOSIT_FEE_MODE" → "USD deposit fee mode" */
function settingLabel(key: string) {
  if (key === "CARD_USD_TO_NGN_RATE") return "USD to NGN rate";
  if (key === "MAX_CARDS_PER_USER") return "Most cards per customer";
  if (key === "MAX_FAILURES_FOR_BLOCK") return "Failed transactions before the card is blocked";
  if (key === "MAX_FAILURES_FOR_DELETE") return "Failed transactions before the card is deleted";
  if (key === "CARD_UNFREEZE_FEE_NGN") return "Unfreeze fee (NGN)";
  const s = key.replace(/^CARD_/, "").toLowerCase().replace(/_/g, " ").replace(/\b(usd|ngn)\b/g, (m) => m.toUpperCase());
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Changes not saved yet: a string, or null to go back to the default. */
type Edits = Record<string, string | null>;

export default function CardSettingsPage() {
  const settings = useApi(() => getCardSettings(), "card-settings");
  const [edits, setEdits] = useState<Edits>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reviewing, setReviewing] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const rows = settings.data ?? [];
  const byKey = new Map(rows.map((s) => [s.key, s]));
  const changes = Object.entries(edits).filter(([k, v]) => {
    const s = byKey.get(k);
    return s && (v === null ? s.overridden : v !== (s.value ?? ""));
  });

  const edit = (key: string, value: string | null) => {
    setEdits((e) => ({ ...e, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  };
  const valueOf = (s: CardSetting) => (s.key in edits ? (edits[s.key] ?? s.default ?? "") : (s.value ?? ""));

  if (forbidden(settings.error)) return <NoAccess what="Card pricing settings" permission="view card type" />;

  const groups = SETTING_GROUPS.map((g) => ({ g, items: rows.filter((s) => settingGroup(s.key) === g) })).filter((x) => x.items.length);

  return (
    <>
      <PageHeader
        crumbs={["Cards", "Pricing settings"]}
        title="Card pricing settings"
        description="Exchange rate, limits offered, fees and safety limits for cards. Changes apply from the next request."
        actions={
          <>
            {changes.length > 0 && (
              <button className={btnSecondary} onClick={() => { setEdits({}); setErrors({}); }}>
                Discard changes
              </button>
            )}
            <button className={btnPrimary} disabled={!changes.length} onClick={() => setReviewing(true)}>
              <Icon name="save" className="text-[16px]" /> Review {changes.length || ""} change{changes.length === 1 ? "" : "s"}
            </button>
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {Object.values(errors).some(Boolean) && <Alert tone="error">Nothing was saved: fix the highlighted settings and try again.</Alert>}

      {settings.error && !settings.data ? (
        <Alert tone="error">{settings.error}</Alert>
      ) : !settings.data ? (
        <Loading label="Loading card settings..." />
      ) : (
        groups.map(({ g, items }) => (
          <Panel key={g} title={g} actions={g === "Limits offered to customers" ? <Link href="/cards/products" className="text-[12px] font-bold text-secondary hover:underline">Card products</Link> : undefined}>
            {g === "Limits offered to customers" && (
              <p className="px-4 pt-3 text-[12px] text-on-surface-variant">A card product is offered to customers only if its limit is in this list.</p>
            )}
            {g === "Fee rules" ? (
              <FeeRules items={items} valueOf={valueOf} edit={edit} edits={edits} errors={errors} />
            ) : (
              <ul className="divide-y divide-outline-variant">
                {items.map((s) => (
                  <SettingRow key={s.key} s={s} value={valueOf(s)} pending={s.key in edits} error={errors[s.key]} onChange={(v) => edit(s.key, v)} onReset={() => edit(s.key, null)} />
                ))}
              </ul>
            )}
          </Panel>
        ))
      )}

      {reviewing && (
        <ReviewModal
          changes={changes}
          byKey={byKey}
          onClose={() => setReviewing(false)}
          onSaved={(message, data) => {
            setReviewing(false);
            setEdits({});
            setErrors({});
            setNotice({ tone: "success", text: message });
            if (Array.isArray(data)) settings.setData(data);
            settings.reload();
          }}
          onInvalid={(fields, message) => {
            setReviewing(false);
            setErrors(fields);
            setNotice({ tone: "error", text: message });
          }}
        />
      )}
    </>
  );
}

function SettingInfo({ s }: { s: CardSetting }) {
  return (
    <div className="min-w-0">
      <p className="font-bold text-body-sm flex flex-wrap items-center gap-1.5">
        {settingLabel(s.key)} {s.overridden ? <Tag tone="blue">Changed</Tag> : <Tag tone="grey">Default</Tag>}
      </p>
      <p className="font-mono text-[11px] text-outline">{s.key}</p>
      {s.help && <p className="text-[12px] text-on-surface-variant">{s.help}</p>}
    </div>
  );
}

function SettingRow({ s, value, pending, error, onChange, onReset }: {
  s: CardSetting;
  value: string;
  pending: boolean;
  error?: string;
  onChange: (v: string) => void;
  onReset: () => void;
}) {
  return (
    <li className={`p-4 grid gap-2 md:grid-cols-[1fr_18rem] items-start ${pending ? "bg-[#FFF8E1]/50" : ""}`}>
      <SettingInfo s={s} />
      <div>
        <input className={`${inputCls} ${error ? "border-error" : ""}`} value={value} onChange={(e) => onChange(e.target.value)} aria-label={settingLabel(s.key)} />
        <p className="text-[11px] text-outline mt-1">
          {s.rule}
          {s.rule ? " · " : ""}Default <span className="font-mono">{s.default ?? "—"}</span>
          {s.overridden && (
            <button type="button" className="ml-2 text-secondary font-bold hover:underline" onClick={onReset}>Use default</button>
          )}
        </p>
        {error && <p className="text-[11px] text-error mt-0.5">{error}</p>}
      </div>
    </li>
  );
}

/** Mode and value side by side for each fee: deposit, withdrawal, transaction, failed transaction. */
function FeeRules({ items, valueOf, edit, edits, errors }: {
  items: CardSetting[];
  valueOf: (s: CardSetting) => string;
  edit: (key: string, value: string | null) => void;
  edits: Edits;
  errors: Record<string, string>;
}) {
  const modes = items.filter((s) => s.key.endsWith("_FEE_MODE"));
  const others = items.filter((s) => !s.key.endsWith("_FEE_MODE") && !modes.some((m) => m.key.replace(/_MODE$/, "_VALUE") === s.key));
  return (
    <>
      <p className="px-4 pt-3 text-[12px] text-on-surface-variant">
        <b>Fixed</b> is an amount in the card&apos;s currency, <b>percent</b> a percentage. When a fee isn&apos;t set here, the card product&apos;s own fee applies.
      </p>
      <ul className="divide-y divide-outline-variant">
        {modes.map((m) => {
          const v = items.find((s) => s.key === m.key.replace(/_MODE$/, "_VALUE"));
          const mode = valueOf(m);
          const currency = /_NGN_/.test(m.key) ? "NGN" : "USD";
          const pending = m.key in edits || (!!v && v.key in edits);
          return (
            <li key={m.key} className={`p-4 grid gap-2 md:grid-cols-[1fr_9rem_9rem] items-start ${pending ? "bg-[#FFF8E1]/50" : ""}`}>
              <div className="min-w-0">
                <p className="font-bold text-body-sm flex flex-wrap items-center gap-1.5">
                  {settingLabel(m.key).replace(/ mode$/, "")}
                  {m.overridden || v?.overridden ? <Tag tone="blue">Set</Tag> : <Tag tone="grey">Product fee</Tag>}
                </p>
                <p className="font-mono text-[11px] text-outline">{m.key.replace(/_MODE$/, "_*")}</p>
                {(m.overridden || v?.overridden) && (
                  <button
                    type="button"
                    className="text-[11px] text-secondary font-bold hover:underline"
                    onClick={() => {
                      edit(m.key, null);
                      if (v) edit(v.key, null);
                    }}
                  >
                    Go back to the product&apos;s fee
                  </button>
                )}
              </div>
              <div>
                <select className={`${inputCls} ${errors[m.key] ? "border-error" : ""}`} value={mode} onChange={(e) => edit(m.key, e.target.value || null)} aria-label={settingLabel(m.key)}>
                  <option value="">Not set</option>
                  <option value="fixed">Fixed</option>
                  <option value="percent">Percent</option>
                </select>
                {errors[m.key] && <p className="text-[11px] text-error mt-0.5">{errors[m.key]}</p>}
              </div>
              {v && (
                <div>
                  <div className="relative">
                    <input
                      className={`${inputCls} pr-10 ${errors[v.key] ? "border-error" : ""}`}
                      value={valueOf(v)}
                      onChange={(e) => edit(v.key, e.target.value)}
                      disabled={!mode}
                      inputMode="decimal"
                      aria-label={settingLabel(v.key)}
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-outline">{mode === "percent" ? "%" : currency}</span>
                  </div>
                  {errors[v.key] && <p className="text-[11px] text-error mt-0.5">{errors[v.key]}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {others.length > 0 && (
        <ul className="divide-y divide-outline-variant border-t border-outline-variant">
          {others.map((s) => (
            <SettingRow key={s.key} s={s} value={valueOf(s)} pending={s.key in edits} error={errors[s.key]} onChange={(val) => edit(s.key, val)} onReset={() => edit(s.key, null)} />
          ))}
        </ul>
      )}
    </>
  );
}

function ReviewModal({ changes, byKey, onClose, onSaved, onInvalid }: {
  changes: [string, string | null][];
  byKey: Map<string, CardSetting>;
  onClose: () => void;
  onSaved: (message: string, data: unknown) => void;
  onInvalid: (fields: Record<string, string>, message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    const values = Object.fromEntries(changes.map(([k, v]) => [k, v === null ? null : v.trim()]));
    let res: Awaited<ReturnType<typeof updateCardSettings>> | null = null;
    let failure: unknown = null;
    try {
      res = await updateCardSettings(values);
    } catch (err) {
      failure = err;
    }
    setBusy(false);
    if (res) {
      onSaved(res.message || `${changes.length} setting${changes.length === 1 ? "" : "s"} saved.`, res.data);
      return;
    }
    const fields = fieldErrors(failure);
    if (Object.keys(fields).length) {
      onInvalid(fields, "Nothing was saved: some values aren't valid.");
      return;
    }
    setError(forbidden(failure) ? "You don't have permission to change card settings." : errorMessage(failure, "Couldn't save the settings"));
  };

  return (
    <Modal
      wide
      title="Save card settings?"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Back</button>
          <button className={btnPrimary} onClick={save} disabled={busy}>{busy ? "Saving…" : `Save ${changes.length} change${changes.length === 1 ? "" : "s"}`}</button>
        </>
      }
    >
      <p className="text-body-sm text-on-surface-variant">These apply to customers from their next request. All are checked first: if one is invalid, none is saved.</p>
      {error && <Alert tone="error">{error}</Alert>}
      <table className="w-full text-body-sm">
        <thead>
          <tr className="text-left text-[10px] uppercase text-outline">
            <th className="py-1 pr-2">Setting</th>
            <th className="py-1 pr-2">Now</th>
            <th className="py-1">New</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">
          {changes.map(([k, v]) => {
            const s = byKey.get(k);
            return (
              <tr key={k}>
                <td className="py-1.5 pr-2">{settingLabel(k)}</td>
                <td className="py-1.5 pr-2 font-mono text-[12px] text-on-surface-variant">{s?.value ?? "—"}</td>
                <td className="py-1.5 font-mono text-[12px] font-bold">{v === null ? <span className="font-sans font-normal">Default ({s?.default ?? "not set"})</span> : v || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Modal>
  );
}
