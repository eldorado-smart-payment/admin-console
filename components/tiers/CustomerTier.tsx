"use client";

/** Account tiers (§17): one customer's tier, limits, today's usage and lock, with downgrade and refresh. */
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, Field, Loading, Modal, Panel, SelectField, Tag, btnDanger, btnSecondary, inputCls,
} from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage, formatMoney } from "@/lib/format";
import {
  TIERS, downgradeCustomerTier, getCustomerTier, refreshCustomerTier, type CustomerTier, type TierLimits,
} from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

export const tierLabel = (t: string | null | undefined) => (t ? t.replace(/^tier(\d)$/, "Tier $1") : "—");

/** Naira, or "Unlimited" for null. */
export const limitText = (v: string | null | undefined) => (v === null || v === undefined ? "Unlimited" : formatMoney(v));

export const LIMIT_ROWS: { key: keyof TierLimits; label: string }[] = [
  { key: "single_transfer", label: "Single transfer" },
  { key: "daily_transfer", label: "Daily debits" },
  { key: "max_balance", label: "Max balance" },
  { key: "single_inflow", label: "Single inflow" },
  { key: "single_airtime", label: "Single airtime" },
  { key: "daily_airtime", label: "Daily airtime" },
  { key: "single_betting", label: "Single betting" },
  { key: "daily_betting", label: "Daily betting" },
];

const MIN_REASON = 10;

export function CustomerTierPanel({ userId }: { userId: number | string }) {
  const { data, setData, error, loading, reload } = useApi(() => getCustomerTierOrNull(userId), `tier:${userId}`);
  const [downgrading, setDowngrading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const refresh = async () => {
    setRefreshing(true);
    setActionError(null);
    try {
      const res = await refreshCustomerTier(userId);
      setData(res.data);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setRefreshing(false);
    }
  };

  const canDowngrade = data ? TIERS.indexOf(data.tier as (typeof TIERS)[number]) > 0 : false;

  return (
    <Panel
      title="Account tier"
      actions={
        data && (
          <>
            <button className={btnSecondary} disabled={refreshing} onClick={refresh} title="Clear the cached tier and re-check the balance-cap lock">
              <Icon name="sync" className="text-[16px]" /> {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            {canDowngrade && (
              <button className={btnDanger} onClick={() => setDowngrading(true)}>
                <Icon name="south" className="text-[16px]" /> Downgrade
              </button>
            )}
          </>
        )
      }
    >
      <div className="p-4 space-y-4">
        {actionError && <Alert tone="error" onClose={() => setActionError(null)}>{actionError}</Alert>}
        {error ? (
          <Alert tone="error">{error}</Alert>
        ) : data === null ? (
          <p className="text-body-sm text-on-surface-variant">Viewing tiers needs the <b>view KYC info</b> permission.</p>
        ) : loading || !data ? (
          <Loading label="Loading tier..." />
        ) : (
          <TierDetails tier={data} />
        )}
      </div>
      {downgrading && data && (
        <DowngradeModal
          current={data}
          onClose={() => setDowngrading(false)}
          onDone={(next) => {
            setData(next);
            setDowngrading(false);
            reload();
          }}
        />
      )}
    </Panel>
  );
}

/** null when the staff user can't read tiers, so the panel can explain instead of erroring. */
async function getCustomerTierOrNull(userId: number | string) {
  try {
    return await getCustomerTier(userId);
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return null;
    throw err;
  }
}

function TierDetails({ tier }: { tier: CustomerTier }) {
  const acc = tier.account;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-headline-md font-bold text-primary">{tierLabel(tier.tier)}</span>
        {acc?.outbound_locked && <Tag tone="red">Outgoing payments locked</Tag>}
        {acc?.over_cap && <Tag tone="amber">Over balance cap</Tag>}
        {tier.next_tier && <span className="text-[12px] text-outline">Next: {tierLabel(tier.next_tier)}</span>}
      </div>

      {acc?.outbound_locked && (
        <Alert tone="warning">
          {acc.lock_reason || "Outgoing payments are locked."} The lock lifts when the customer upgrades or the balance falls under the cap.
        </Alert>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-body-sm">
        <Figure label="Balance" value={acc ? formatMoney(acc.balance) : "—"} />
        <Figure label="Balance cap" value={acc ? limitText(acc.balance_cap) : "—"} />
        <Figure label="Debits today" value={formatMoney(tier.used_today.total)} sub={`Left ${limitText(tier.remaining_today.transfers)}`} />
        <Figure label="Airtime / betting today" value={`${formatMoney(tier.used_today.airtime)} / ${formatMoney(tier.used_today.betting)}`} />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-body-sm">
          <thead>
            <tr className="text-[10px] uppercase text-outline text-left">
              <th className="py-1 pr-3 font-bold">Limit</th>
              <th className="py-1 pr-3 font-bold text-right">Amount</th>
              <th className="py-1 font-bold text-right">Left today</th>
            </tr>
          </thead>
          <tbody>
            {LIMIT_ROWS.map(({ key, label }) => (
              <tr key={key} className="border-t border-outline-variant/40">
                <td className="py-1.5 pr-3">{label}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{limitText(tier.limits[key])}</td>
                <td className="py-1.5 text-right tabular-nums text-on-surface-variant">
                  {key === "daily_transfer"
                    ? limitText(tier.remaining_today.transfers)
                    : key === "daily_airtime"
                      ? limitText(tier.remaining_today.airtime)
                      : key === "daily_betting"
                        ? limitText(tier.remaining_today.betting)
                        : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid sm:grid-cols-2 gap-4 text-body-sm">
        <Requirements title={`${tierLabel(tier.tier)} needs`} items={tier.requirements} />
        {tier.next_tier && <Requirements title={`${tierLabel(tier.next_tier)} needs`} items={tier.next_tier_requirements} />}
      </div>
    </>
  );
}

function Figure({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase text-outline">{label}</p>
      <p className="font-bold text-primary tabular-nums">{value}</p>
      {sub && <p className="text-[11px] text-on-surface-variant">{sub}</p>}
    </div>
  );
}

function Requirements({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase text-outline mb-1">{title}</p>
      {items.length ? (
        <ul className="list-disc pl-5 space-y-0.5">
          {items.map((r) => <li key={r}>{r}</li>)}
        </ul>
      ) : (
        <p className="text-outline">Nothing</p>
      )}
    </div>
  );
}

export function DowngradeModal({ current, onClose, onDone }: {
  current: CustomerTier;
  onClose: () => void;
  onDone: (next: CustomerTier) => void;
}) {
  const lower = TIERS.slice(0, Math.max(0, TIERS.indexOf(current.tier as (typeof TIERS)[number])));
  const [tier, setTier] = useState<string>(lower[lower.length - 1] ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const short = reason.trim().length < MIN_REASON;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await downgradeCustomerTier(current.user.id, { tier, reason: reason.trim() });
      onDone(res.data);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Downgrade ${current.user.name || current.user.email}`}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnDanger} disabled={busy || !tier || short} onClick={submit}>
            {busy ? "Downgrading…" : `Downgrade to ${tierLabel(tier)}`}
          </button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <p className="text-body-sm text-on-surface-variant">
        From <b>{tierLabel(current.tier)}</b>. The new limits and balance cap apply immediately, and the action is logged with your reason.
        Upgrades go through KYC verification, not here. The customer&apos;s tier at 9PSB is not changed.
      </p>
      <SelectField
        label="New tier"
        value={tier}
        onChange={setTier}
        options={lower.map((t) => ({ value: t, label: tierLabel(t) }))}
        placeholder={null}
        className="w-full sm:w-48"
      />
      <Field label="Reason" hint={`At least ${MIN_REASON} characters, e.g. "NIN document found to be invalid".`}>
        <textarea className={`${inputCls} min-h-24`} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Modal>
  );
}
