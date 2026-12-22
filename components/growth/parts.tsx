"use client";

/** Shared pieces of the Growth Hub section. */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ReasonModal, writeError } from "@/components/support/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, DetailGrid, Field, Modal, Tag, btnDanger, btnPrimary, btnSecondary, inputCls, type Column, type Notice } from "@/components/ui/kit";
import { fetchUsers } from "@/lib/api";
import { formatDateTime, formatMoney, labelize, toNumber } from "@/lib/format";
import {
  GROWTH_REASON_MIN, campaignPhase, rewardActions, runRewardAction,
  type Campaign, type CampaignKind, type Person, type Referral, type Reward, type RewardAction,
} from "@/lib/growthApi";
import { useApi, useDebounced, useFilters } from "@/lib/useApi";

export const KIND_LABEL: Record<CampaignKind, string> = {
  referral: "Referral programme",
  cashback: "Cashback",
  challenge: "Challenge",
  leaderboard: "Leaderboard",
};

export const REWARD_KIND_LABEL: Record<string, string> = {
  referrer: "Referral (referrer)",
  referee: "Referral (welcome)",
  campaign: "Cashback campaign",
  challenge: "Challenge",
  leaderboard: "Leaderboard prize",
  adjustment: "Manual",
};

export const REFERRAL_STATUS_LABEL: Record<string, string> = {
  PENDING: "Code applied",
  REGISTERED: "Registered",
  VERIFIED: "KYC verified",
  QUALIFIED: "Qualified",
  REWARDED: "Rewarded",
  REJECTED: "Rejected",
  REVERSED: "Reversed",
  EXPIRED: "Expired",
};

const CATEGORY_LABEL: Record<string, string> = {
  p2p_transfer: "Eldorado transfer",
  cable_tv: "Cable TV",
  card_funding: "Virtual card funding",
};
export const categoryLabel = (c: string) => CATEGORY_LABEL[c] ?? labelize(c);
export const optionsOf = (values: readonly string[], label: (v: string) => string = labelize) => values.map((value) => ({ value, label: label(value) }));

const FLAG_TEXT: Record<string, string> = {
  shared_device: "Same device as the referrer",
  shared_ip: "Same IP address as the referrer",
  many_rewards_today: "Many rewards in 24 hours",
  same_identity: "Both accounts have the same NIN",
};

type Tone = "green" | "red" | "amber" | "blue" | "grey";
const PHASE: Record<string, [string, Tone]> = {
  draft: ["Draft", "grey"],
  pending_approval: ["Awaiting approval", "amber"],
  scheduled: ["Scheduled", "blue"],
  live: ["Live", "green"],
  paused: ["Paused", "amber"],
  ended: ["Ended", "grey"],
  cancelled: ["Cancelled", "red"],
};
export function CampaignTag({ campaign, now }: { campaign: Pick<Campaign, "status" | "starts_at" | "ends_at">; now: number }) {
  const [label, tone] = PHASE[campaignPhase(campaign, now)] ?? [campaign.status, "grey"];
  return <Tag tone={tone}>{label}</Tag>;
}

const REWARD_TONE: Record<string, Tone> = { PENDING: "amber", APPROVED: "blue", CREDITED: "green", REDEEMED: "green", EXPIRED: "grey", REJECTED: "red", REVERSED: "red" };
export const RewardTag = ({ status }: { status: string }) => <Tag tone={REWARD_TONE[status] ?? "grey"} value={status} />;

const REFERRAL_TONE: Record<string, Tone> = { PENDING: "amber", REGISTERED: "blue", VERIFIED: "blue", QUALIFIED: "green", REWARDED: "green", REJECTED: "red", REVERSED: "red", EXPIRED: "grey" };
export const ReferralTag = ({ status }: { status: string }) => <Tag tone={REFERRAL_TONE[status] ?? "grey"}>{REFERRAL_STATUS_LABEL[status] ?? status}</Tag>;

export function RiskFlags({ flags }: { flags: string[] | null | undefined }) {
  if (!flags?.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {flags.map((f) => (
        <Tag key={f} tone="red">{FLAG_TEXT[f] ?? labelize(f)}</Tag>
      ))}
    </span>
  );
}

/** A customer, linked to their Growth Hub record. */
export function PersonLink({ person }: { person: Person | null | undefined }) {
  if (!person) return <span className="text-outline">—</span>;
  return (
    <div className="min-w-0">
      <Link href={`/growth/customers/${person.id}`} className="font-bold text-secondary hover:underline" onClick={(e) => e.stopPropagation()}>
        {person.name || `Customer ${person.id}`}
      </Link>
      {person.phone_number && <p className="text-[11px] text-outline">{person.phone_number}</p>}
    </div>
  );
}

/** Committed budget as a bar: amber from 80%, red from 95%. */
export function BudgetBar({ budget, committed }: { budget: unknown; committed: unknown }) {
  const total = toNumber(budget) ?? 0;
  const used = toNumber(committed) ?? 0;
  const pct = total > 0 ? (used / total) * 100 : 0;
  const color = pct >= 95 ? "bg-error" : pct >= 80 ? "bg-[#EF6C00]" : "bg-[#2E7D32]";
  return (
    <div className="min-w-36">
      <div className="h-1.5 rounded-full bg-surface-container overflow-hidden" role="img" aria-label={`${pct.toFixed(1)}% of the budget committed`}>
        <div className={`h-full ${color}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <p className="text-[11px] text-on-surface-variant mt-1 tabular-nums whitespace-nowrap">
        {formatMoney(used)} of {formatMoney(total)}
      </p>
    </div>
  );
}

/** `useFilters` that starts from the page's own URL, so other pages can link to a filtered list. "Clear filters" empties them all. */
export function useUrlFilters<F extends Record<string, string>>(blank: F) {
  const params = useSearchParams();
  const initial = Object.fromEntries(Object.entries(blank).map(([k, v]) => [k, params?.get(k) ?? v])) as F;
  const state = useFilters(initial);
  const reset = () => {
    for (const k of Object.keys(blank)) state.set(k, blank[k as keyof F]);
  };
  return { ...state, reset };
}

/** Runs one write and reports how it went. */
export function useWrite() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const run = async <T,>(action: () => Promise<T>, fallback: string): Promise<T | null> => {
    setBusy(true);
    setError(null);
    setFailure(null);
    let result: T | null = null;
    try {
      result = await action();
    } catch (err) {
      setError(writeError(err, fallback));
      setFailure(err);
    }
    setBusy(false);
    return result;
  };
  return { busy, error, failure, run };
}

/** Find one customer by name, email or phone. */
export function CustomerPicker({ value, onChange }: { value: Person | null; onChange: (p: Person | null) => void }) {
  const [text, setText] = useState("");
  const search = useDebounced(text.trim());
  const found = useApi(() => fetchUsers({ page: 1, search }), search.length >= 3 ? `growth-customer-search:${search}` : null);
  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-outline-variant bg-surface-container-low text-body-sm">
        <span><b>{value.name}</b>{value.phone_number ? ` · ${value.phone_number}` : ""}</span>
        <button type="button" className="text-secondary font-bold text-label-md hover:underline" onClick={() => onChange(null)}>Change</button>
      </div>
    );
  }
  const rows = search.length >= 3 ? (found.data?.data?.data ?? []).slice(0, 8) : [];
  return (
    <div>
      <Field label="Customer" hint="Type at least 3 characters of a name, email or phone number.">
        <input className={inputCls} value={text} onChange={(e) => setText(e.target.value)} placeholder="Search customers" />
      </Field>
      {found.error && <Alert tone="error">{found.error}</Alert>}
      {search.length >= 3 && found.loading && <p className="text-[12px] text-outline mt-1">Searching…</p>}
      {search.length >= 3 && !found.loading && !found.error && rows.length === 0 && <p className="text-[12px] text-outline mt-1">No customer matches.</p>}
      {rows.length > 0 && (
        <ul className="mt-1 rounded-lg border border-outline-variant divide-y divide-outline-variant max-h-56 overflow-y-auto">
          {rows.map((u) => (
            <li key={u.id}>
              <button type="button" className="w-full text-left px-3 py-2 hover:bg-surface-container-low" onClick={() => onChange({ id: u.id, name: u.name || u.email, phone_number: u.phone })}>
                <span className="block text-body-sm font-bold text-primary">{u.name || u.email}</span>
                <span className="block text-[11px] text-outline">{[u.email, u.phone].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── Rewards ────────────────────────────────────────────────────────────────

export const rewardColumns: Column<Reward>[] = [
  { key: "customer", header: "Customer", render: (r) => <PersonLink person={r.customer} /> },
  {
    key: "reward",
    header: "Reward",
    render: (r) => (
      <div className="max-w-72">
        <p className="truncate">{r.campaign_name ?? (r.description || "—")}</p>
        <p className="text-[11px] text-outline">{REWARD_KIND_LABEL[r.kind] ?? labelize(r.kind)} · <span className="font-mono">{r.reference}</span></p>
      </div>
    ),
  },
  {
    key: "status",
    header: "Status",
    render: (r) => (
      <div className="space-y-1">
        <span className="flex flex-wrap gap-1">
          <RewardTag status={r.status} />
          {r.status === "PENDING" && r.review_required && <Tag tone="amber">Needs review</Tag>}
          {r.status === "APPROVED" && r.settlement_error && <Tag tone="red">Crediting failed</Tag>}
        </span>
        <RiskFlags flags={r.risk_flags} />
      </div>
    ),
  },
  { key: "created_at", header: "Earned", className: "whitespace-nowrap", render: (r) => formatDateTime(r.created_at) },
  { key: "amount", header: "Amount", align: "right", className: "font-bold tabular-nums whitespace-nowrap", render: (r) => formatMoney(r.amount) },
];

const REWARD_ACTION: Record<RewardAction, { label: string; danger?: boolean }> = {
  approve: { label: "Approve" },
  reject: { label: "Reject", danger: true },
  reverse: { label: "Reverse", danger: true },
  retry: { label: "Retry crediting" },
};

/** What happened to a reward after a write, e.g. "₦200.00 was credited to Ada". */
export function rewardOutcome(r: Reward): string {
  const what = `${formatMoney(r.amount)} for ${r.customer.name}`;
  if (r.status === "CREDITED") return `${what} was credited to their reward balance.`;
  if (r.status === "APPROVED") return r.settlement_error ? `${what} is approved, but crediting failed: ${r.settlement_error}` : `${what} is approved. It will be credited ${r.available_at ? `on ${formatDateTime(r.available_at)}` : "shortly"}.`;
  if (r.status === "REVERSED") {
    const lost = toNumber(r.unrecovered_amount) ?? 0;
    return `${what} was reversed. ${formatMoney(r.recovered_amount)} was taken back${lost > 0 ? `; ${formatMoney(lost)} had already been spent and couldn't be recovered` : ""}.`;
  }
  return `${what} was rejected.`;
}

/** One reward in full, with the actions its status allows. */
export function RewardModal({ reward: r, onClose, onDone }: { reward: Reward; onClose: () => void; onDone: (notice: NonNullable<Notice>) => void }) {
  const [asking, setAsking] = useState<"reject" | "reverse" | null>(null);
  const [now] = useState(() => Date.now());
  const { busy, error, run } = useWrite();
  const actions = rewardActions(r, now);

  const act = async (action: RewardAction) => {
    if (action === "reject" || action === "reverse") return setAsking(action);
    const res = await run(() => runRewardAction(r.id, action), `Couldn't ${REWARD_ACTION[action].label.toLowerCase()} this reward`);
    if (!res) return;
    // Approving can succeed while the payment behind it fails.
    onDone({ tone: res.data.status === "APPROVED" && res.data.settlement_error ? "warning" : "success", text: rewardOutcome(res.data) });
  };

  if (asking) {
    return (
      <ReasonModal
        title={`${REWARD_ACTION[asking].label} ${formatMoney(r.amount)} for ${r.customer.name}?`}
        effect={asking === "reject"
          ? "The customer won't be paid this reward, and its amount goes back to the campaign budget."
          : "This takes back whatever is still in the customer's reward balance. Anything already spent can't be recovered, and their main wallet isn't touched."}
        button={REWARD_ACTION[asking].label}
        danger
        minLength={GROWTH_REASON_MIN}
        onSubmit={async (reason) => rewardOutcome((await runRewardAction(r.id, asking, reason)).data)}
        onClose={() => setAsking(null)}
        onDone={(text) => onDone({ tone: "success", text })}
      />
    );
  }

  return (
    <Modal
      wide
      title={<>{formatMoney(r.amount)} <RewardTag status={r.status} /></>}
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Close</button>
          {[...actions].reverse().map((a) => (
            <button key={a} className={REWARD_ACTION[a].danger ? btnDanger : btnPrimary} onClick={() => act(a)} disabled={busy}>
              {busy && !REWARD_ACTION[a].danger ? "Working…" : REWARD_ACTION[a].label}
            </button>
          ))}
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      {r.risk_flags?.length > 0 && <Alert tone="warning"><p className="mb-1">Check these before approving:</p><RiskFlags flags={r.risk_flags} /></Alert>}
      {r.settlement_error && <Alert tone="error">Crediting failed after {r.settlement_attempts} attempt{r.settlement_attempts === 1 ? "" : "s"}: {r.settlement_error}</Alert>}
      <DetailGrid
        items={[
          { label: "Customer", value: <PersonLink person={r.customer} /> },
          { label: "Type", value: REWARD_KIND_LABEL[r.kind] ?? labelize(r.kind) },
          { label: "Campaign", value: r.campaign ? <Link className="text-secondary font-bold hover:underline" href={`/growth/campaigns/${r.campaign}`}>{r.campaign_name}</Link> : null },
          { label: "Reference", value: <span className="font-mono text-[12px]">{r.reference}</span> },
          { label: "For", value: r.description || null },
          { label: "Earned", value: formatDateTime(r.created_at) },
          { label: "Can be credited from", value: formatDateTime(r.available_at) },
          { label: "Reviewed by", value: r.approved_by ? r.approved_by.name : null },
          { label: "Approved", value: formatDateTime(r.approved_at) },
          { label: "Credited", value: formatDateTime(r.credited_at) },
          ...(r.status === "REVERSED"
            ? [
                { label: "Reversed", value: formatDateTime(r.reversed_at) },
                { label: "Taken back", value: formatMoney(r.recovered_amount) },
                { label: "Not recovered", value: formatMoney(r.unrecovered_amount) },
              ]
            : []),
          ...(r.status_reason ? [{ label: "Reason", value: r.status_reason }] : []),
        ]}
      />
    </Modal>
  );
}

// ─── Referrals ──────────────────────────────────────────────────────────────

export const referralColumns: Column<Referral>[] = [
  { key: "referrer", header: "Referrer", render: (r) => <PersonLink person={r.referrer} /> },
  { key: "referee", header: "New customer", render: (r) => <PersonLink person={r.referee} /> },
  { key: "code", header: "Code", render: (r) => <span className="font-mono text-[12px]">{r.code}</span> },
  { key: "status", header: "Status", render: (r) => <div className="space-y-1"><ReferralTag status={r.status} /><RiskFlags flags={r.risk_flags} /></div> },
  { key: "campaign", header: "Programme", render: (r) => r.campaign_name ?? <span className="text-outline">—</span> },
  { key: "registered_at", header: "Registered", className: "whitespace-nowrap", render: (r) => formatDateTime(r.registered_at) },
];

/** A labelled group inside a form. */
export function FormSection({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="bg-white rounded-xl border border-outline-variant p-4 space-y-3">
      <div>
        <h3 className="text-body-lg font-bold text-primary">{title}</h3>
        {hint && <p className="text-[12px] text-on-surface-variant">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export function Check({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className="flex items-start gap-2 text-body-sm">
      <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />
      <span><b>{label}</b>{hint && <span className="block text-[12px] text-outline">{hint}</span>}</span>
    </label>
  );
}

export function LinkButton({ href, icon, children }: { href: string; icon: string; children: ReactNode }) {
  return <Link href={href} className={btnSecondary}><Icon name={icon} className="text-[16px]" /> {children}</Link>;
}
