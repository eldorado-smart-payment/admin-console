"use client";

/** The parts of a campaign's page: workflow dialogs, report, rules, standings and participants. */
import Link from "next/link";
import { useState } from "react";
import { PersonLink, RewardTag, categoryLabel, Check, useWrite } from "@/components/growth/parts";
import { ReasonModal } from "@/components/support/parts";
import {
  Alert, DataTable, DetailGrid, Field, Loading, Modal, Pager, Panel, SelectField, StatCard, Tag, btnLink, btnPrimary, btnSecondary, inputCls, type Column,
} from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney, formatPercent, labelize, toNumber } from "@/lib/format";
import {
  GROWTH_REASON_MIN, REWARD_STATUSES, disqualify, getCampaignReport, getLeaderboard, listParticipants, reinstate, runCampaignAction,
  type Campaign, type CampaignAction, type CashbackRules, type ChallengeRules, type LeaderboardRow, type LeaderboardRules, type Participant, type Person, type ReferralRules,
} from "@/lib/growthApi";
import { useApi } from "@/lib/useApi";

// ─── Workflow ───────────────────────────────────────────────────────────────

type ReasonAction = "reject" | "pause" | "end" | "cancel";
const REASON_TEXT: Record<ReasonAction, { title: string; button: string; effect: string; done: string }> = {
  reject: { title: "Send this campaign back?", button: "Send back", effect: "It returns to draft, and the creator sees your reason.", done: "Campaign sent back to draft." },
  pause: { title: "Pause this campaign?", button: "Pause", effect: "Customers earn nothing until it's resumed. Rewards already earned are kept.", done: "Campaign paused." },
  end: { title: "End this campaign now?", button: "End campaign", effect: "It can't be restarted. Rewards already earned are kept.", done: "Campaign ended." },
  cancel: { title: "Cancel this campaign?", button: "Cancel campaign", effect: "It can't be restarted.", done: "Campaign cancelled." },
};
const CONFIRM_TEXT: Record<Exclude<CampaignAction, ReasonAction>, { title: string; button: string; effect: string; done: string }> = {
  submit: { title: "Submit for approval?", button: "Submit", effect: "Someone else reviews it. Changing it before then sends it back to draft.", done: "Campaign submitted for approval." },
  approve: { title: "Approve this campaign?", button: "Approve", effect: "It goes live at its start time, or straight away if that has passed. Its rules can't be changed afterwards.", done: "Campaign approved." },
  resume: { title: "Resume this campaign?", button: "Resume", effect: "Customers can earn from it again.", done: "Campaign resumed." },
  finalize: {
    title: "Finalise the leaderboard?",
    button: "Finalise results",
    effect: "This saves the ranking for good and can't be repeated. Disqualify anyone who shouldn't win first. Prize badges are awarded at once, and prize money waits in Rewards for approval.",
    done: "Leaderboard finalised. The winners' rewards are waiting for approval in Rewards.",
  },
};

export function CampaignActionModal({ campaign: c, action, onClose, onDone }: { campaign: Campaign; action: CampaignAction; onClose: () => void; onDone: (text: string) => void }) {
  const [keep, setKeep] = useState(false);
  const [note, setNote] = useState("");
  const { busy, error, run } = useWrite();

  if (action === "reject" || action === "pause" || action === "end" || action === "cancel") {
    const t = REASON_TEXT[action];
    return (
      <ReasonModal
        title={t.title}
        effect={t.effect}
        button={t.button}
        danger={action === "cancel" || action === "end"}
        minLength={GROWTH_REASON_MIN}
        onSubmit={async (reason) => {
          await runCampaignAction(c.id, action, action === "cancel" ? { reason, keep_pending_rewards: keep } : { reason });
          return t.done;
        }}
        onClose={onClose}
        onDone={onDone}
      >
        {action === "cancel" && (
          <Check checked={keep} onChange={setKeep} label="Keep rewards already earned" hint="Unticked, every reward not yet credited is rejected and those customers aren't paid." />
        )}
      </ReasonModal>
    );
  }

  const t = CONFIRM_TEXT[action];
  const submit = async () => {
    const res = await run(() => runCampaignAction(c.id, action, action === "approve" ? { note: note.trim() } : {}), `Couldn't ${t.button.toLowerCase()}`);
    if (res) onDone(t.done);
  };
  return (
    <Modal
      title={t.title}
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Back</button>
          <button className={btnPrimary} onClick={submit} disabled={busy}>{busy ? "Working…" : t.button}</button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <p className="text-body-sm text-on-surface-variant">{t.effect}</p>
      {action === "approve" && (
        <>
          <p className="text-body-sm">Budget: <b>{formatMoney(c.budget)}</b>, from {formatDateTime(c.starts_at)} to {formatDateTime(c.ends_at)}.</p>
          <Field label="Note (optional)">
            <textarea className={`${inputCls} min-h-16`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          </Field>
        </>
      )}
    </Modal>
  );
}

// ─── Report ─────────────────────────────────────────────────────────────────

export function ReportPanel({ campaign: c, tick }: { campaign: Campaign; tick: number }) {
  const report = useApi(() => getCampaignReport(c.id), `growth-report:${c.id}:${tick}`);
  const r = report.data;
  if (!r) return <Panel title="Results">{report.error ? <div className="p-4"><Alert tone="error">{report.error}</Alert></div> : <Loading />}</Panel>;
  const lost = toNumber(r.unrecovered_total) ?? 0;
  return (
    <section className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Paid to customers" value={formatMoney(r.paid_total)} sub={`${formatCount(r.customers_rewarded)} customer${r.customers_rewarded === 1 ? "" : "s"} rewarded`} />
        <StatCard label="Budget left" value={formatMoney(r.budget_left)} sub={`${formatPercent(r.budget_used_pct)} committed`} tone={(toNumber(r.budget_used_pct) ?? 0) >= 95 ? "bad" : undefined} />
        <StatCard label="Cost per rewarded customer" value={formatMoney(r.cost_per_rewarded_customer)} />
        <StatCard label="Participants" value={formatCount(r.participants)} sub={`${formatCount(r.disqualified)} disqualified`} />
        {r.referrals && (
          <>
            <StatCard label="Referrals" value={formatCount(r.referrals.total)} sub={`${formatCount(r.referrals.successful)} successful`} />
            <StatCard label="Conversion" value={formatPercent(r.referrals.conversion_pct)} />
            <StatCard label="Cost per successful referral" value={formatMoney(r.referrals.cost_per_successful)} />
          </>
        )}
        {c.kind === "challenge" && <StatCard label="Completions" value={formatCount(r.completions)} sub={`${formatPercent(r.completion_rate_pct)} of participants`} />}
        {c.kind === "cashback" && <StatCard label="Qualifying transactions" value={formatCount(r.qualifying_transactions)} sub={`${formatMoney(r.qualifying_value)} in total`} />}
        <StatCard label="Flagged rewards" value={formatCount(r.flagged_rewards)} tone={r.flagged_rewards ? "warn" : undefined} />
        {lost > 0 && <StatCard label="Lost to reversals" value={formatMoney(lost)} tone="bad" />}
      </div>
      <Panel title="Rewards by status">
        <div className="p-4 flex flex-wrap gap-x-6 gap-y-2 text-body-sm">
          {REWARD_STATUSES.filter((s) => r.rewards_by_status[s]).map((s) => (
            <Link key={s} href={`/growth/rewards?campaign_id=${c.id}&status=${s}`} className="flex items-center gap-2 hover:underline">
              <RewardTag status={s} /> <b className="tabular-nums">{formatCount(r.rewards_by_status[s].count)}</b> <span className="text-on-surface-variant tabular-nums">{formatMoney(r.rewards_by_status[s].amount)}</span>
            </Link>
          ))}
          {Object.keys(r.rewards_by_status).length === 0 && <span className="text-on-surface-variant">No rewards yet.</span>}
        </div>
      </Panel>
    </section>
  );
}

// ─── Rules ──────────────────────────────────────────────────────────────────

type Item = { label: string; value: React.ReactNode };
const cats = (list: string[] | undefined, none = "Any") => (list?.length ? list.map(categoryLabel).join(", ") : none);
const cap = (v: unknown, money = false) => (v === null || v === undefined || v === "" ? "No limit" : money ? formatMoney(v) : formatCount(v));
const tier = (t: string | undefined) => (!t || t === "tier0" ? "Any" : `Tier ${t.slice(-1)} and above`);
const prizeText = (p: { amount: unknown; badge_code: string }) => [toNumber(p.amount) ? formatMoney(p.amount) : "", p.badge_code ? `badge: ${p.badge_code}` : ""].filter(Boolean).join(" + ") || "—";

function ruleItems(c: Campaign): Item[] {
  if (c.kind === "referral") {
    const r = c.rules as ReferralRules;
    return [
      { label: "Referrer earns", value: <ul>{(r.tiers ?? []).map((t) => <li key={t.from}>Referral {t.from}{t.to === null ? " and above" : t.to === t.from ? "" : ` to ${t.to}`}: <b>{formatMoney(t.amount)}</b> each</li>)}</ul> },
      { label: "New customer earns", value: toNumber(r.referee_reward) ? formatMoney(r.referee_reward) : "Nothing" },
      { label: "New customer must reach", value: tier(r.referee_min_tier) },
      { label: "Qualifying transaction", value: `${cats(r.qualifying_categories)}, at least ${formatMoney(r.min_transaction_amount)}` },
      { label: "Qualify within", value: `${r.qualify_within_days} days` },
      { label: "Most referrals per referrer", value: cap(r.max_referrals_per_referrer) },
      { label: "Most earned a month", value: cap(r.max_referrer_amount_per_month, true) },
      { label: "Most rewards a day", value: cap(r.max_referrer_rewards_per_day) },
    ];
  }
  if (c.kind === "cashback") {
    const r = c.rules as CashbackRules;
    return [
      { label: "Earned on", value: cats(r.categories) },
      { label: "Reward", value: r.reward_type === "percent" ? `${toNumber(r.reward_value)}%, up to ${formatMoney(r.max_reward)}${toNumber(r.min_reward) ? `, at least ${formatMoney(r.min_reward)}` : ""}` : formatMoney(r.reward_value) },
      { label: "Smallest transaction", value: formatMoney(r.min_amount) },
      { label: "Rewards per customer", value: formatCount(r.max_rewards_per_customer) },
      { label: "Most a customer earns", value: cap(r.max_amount_per_customer, true) },
      { label: "First use only", value: r.first_time_only ? "Yes" : "No" },
    ];
  }
  if (c.kind === "challenge") {
    const r = c.rules as ChallengeRules;
    return [
      { label: "Target", value: `${r.metric === "amount" ? formatMoney(r.target) : formatCount(r.target)} (${labelize(r.metric).toLowerCase()})` },
      { label: "Counted over", value: r.period === "campaign" ? "The whole campaign" : labelize(r.period) },
      { label: "Reward", value: prizeText({ amount: r.reward_amount, badge_code: r.badge_code }) },
      { label: "Completions per customer", value: formatCount(r.max_completions) },
      ...(r.metric === "referrals" ? [] : [{ label: "Transactions that count", value: `${cats(r.categories)}, at least ${formatMoney(r.min_amount)}` }]),
    ];
  }
  const r = c.rules as LeaderboardRules;
  return [
    { label: "Ranked by", value: labelize(r.metric) },
    { label: "Points", value: Object.entries(r.points ?? {}).map(([k, v]) => `${labelize(k)}: ${v}`).join(", ") },
    { label: "Lowest score to be ranked", value: formatCount(r.min_score) },
    { label: "Prizes", value: <ul>{(r.prizes ?? []).map((p) => <li key={p.rank_from}>Rank {p.rank_from}{p.rank_to === p.rank_from ? "" : `–${p.rank_to}`}: <b>{prizeText(p)}</b></li>)}</ul> },
    ...(r.metric === "transactions" ? [{ label: "Transactions that count", value: `${cats(r.categories)}, at least ${formatMoney(r.min_amount)}` }] : []),
    ...(r.metric === "challenges_completed" ? [{ label: "Challenges that count", value: r.challenge_campaign_ids?.length ? r.challenge_campaign_ids.map((id) => <Link key={id} className={`${btnLink} mr-2`} href={`/growth/campaigns/${id}`}>#{id}</Link>) : "All" }] : []),
  ];
}

export function RulesPanel({ campaign: c }: { campaign: Campaign }) {
  const e = c.eligibility ?? {};
  return (
    <Panel title="Rules">
      <DetailGrid
        items={[
          ...ruleItems(c),
          { label: "Account tier", value: tier(e.min_tier) },
          { label: "Account age", value: e.min_account_age_days ? `At least ${e.min_account_age_days} days` : "Any" },
          ...(e.new_customers_only ? [{ label: "Customers", value: "New customers only" }] : []),
          ...(e.dormant_days ? [{ label: "Customers", value: `Inactive for ${e.dormant_days} days before the start` }] : []),
        ]}
      />
    </Panel>
  );
}

// ─── Standings and participants ─────────────────────────────────────────────

function DisqualifyModal({ campaignId, person, onClose, onDone }: { campaignId: number; person: Person; onClose: () => void; onDone: (text: string) => void }) {
  return (
    <ReasonModal
      title={`Disqualify ${person.name || `customer ${person.id}`}?`}
      effect="They stop earning in this campaign, and their rewards from it that haven't been credited are rejected. Rejected rewards don't come back if you reinstate them."
      button="Disqualify"
      danger
      minLength={GROWTH_REASON_MIN}
      onSubmit={async (reason) => {
        await disqualify(campaignId, person.id, reason);
        return `${person.name || "Customer"} was disqualified.`;
      }}
      onClose={onClose}
      onDone={onDone}
    />
  );
}

export function LeaderboardPanel({ campaign: c, tick, onChanged }: { campaign: Campaign; tick: number; onChanged: (text: string) => void }) {
  const board = useApi(() => getLeaderboard(c.id), `growth-leaderboard:${c.id}:${tick}`);
  const [target, setTarget] = useState<Person | null>(null);
  const final = board.data?.final ?? false;
  const columns: Column<LeaderboardRow>[] = [
    { key: "rank", header: "Rank", render: (r) => <b className="tabular-nums">{r.rank}</b> },
    { key: "customer", header: "Customer", render: (r) => <PersonLink person={r.customer} /> },
    { key: "score", header: "Score", align: "right", className: "font-bold tabular-nums", render: (r) => formatCount(r.score) },
    { key: "events", header: "Events", align: "right", className: "tabular-nums", render: (r) => formatCount(r.events) },
    { key: "reached_at", header: "Reached", className: "whitespace-nowrap", render: (r) => formatDateTime(r.reached_at) },
    final
      ? { key: "reward", header: "Prize", render: (r) => (r.reward ? <Link className="inline-flex items-center gap-2" href={`/growth/rewards?search=${encodeURIComponent(r.reward)}`}><RewardTag status={r.reward_status ?? ""} /> <span className="font-mono text-[11px] text-secondary">{r.reward}</span></Link> : <span className="text-outline">—</span>) }
      : { key: "prize", header: "Would win", render: (r) => (r.prize ? <b>{prizeText(r.prize)}</b> : <span className="text-outline">—</span>) },
    // After finalising, disqualifying still rejects the winner's unpaid prize.
    { key: "act", header: "", align: "right", render: (r) => <button className={btnLink} onClick={() => setTarget(r.customer)}>Disqualify</button> },
  ];
  return (
    <Panel title={final ? "Final results" : "Standings"} actions={<span className="text-[11px] text-outline">{final ? `Finalised ${formatDateTime(c.finalized_at)}` : "Top 500. Staff see real names; customers see masked ones."}</span>}>
      <div className="max-h-[32rem] overflow-y-auto">
        <DataTable columns={columns} rows={board.data?.rows ?? []} rowKey={(r) => r.customer.id} loading={board.loading} error={board.error} empty="Nobody has scored yet." />
      </div>
      {target && <DisqualifyModal campaignId={c.id} person={target} onClose={() => setTarget(null)} onDone={(t) => { setTarget(null); onChanged(t); }} />}
    </Panel>
  );
}

export function ParticipantsPanel({ campaignId, tick, onChanged }: { campaignId: number; tick: number; onChanged: (text: string) => void }) {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const query = { status, page, page_size: 25 };
  const list = useApi(() => listParticipants(campaignId, query), `growth-participants:${campaignId}:${tick}:${JSON.stringify(query)}`);
  const [target, setTarget] = useState<Person | null>(null);
  const { busy, error, run } = useWrite();
  const restore = async (p: Participant) => {
    if (await run(() => reinstate(campaignId, p.customer.id), "Couldn't reinstate this customer")) onChanged(`${p.customer.name || "Customer"} was reinstated.`);
  };
  const columns: Column<Participant>[] = [
    { key: "customer", header: "Customer", render: (p) => <PersonLink person={p.customer} /> },
    {
      key: "status",
      header: "Status",
      render: (p) => (
        <div>
          <Tag tone={p.status === "disqualified" ? "red" : p.status === "completed" ? "blue" : "green"} value={p.status} />
          {p.disqualified_reason && <p className="text-[11px] text-outline mt-0.5 max-w-64">{p.disqualified_reason}</p>}
        </div>
      ),
    },
    { key: "completions", header: "Completions", align: "right", className: "tabular-nums", render: (p) => formatCount(p.completions) },
    { key: "joined_at", header: "Joined", className: "whitespace-nowrap", render: (p) => formatDateTime(p.joined_at) },
    {
      key: "act",
      header: "",
      align: "right",
      render: (p) => p.status === "disqualified"
        ? <button className={btnLink} disabled={busy} onClick={() => restore(p)}>Reinstate</button>
        : <button className={btnLink} onClick={() => setTarget(p.customer)}>Disqualify</button>,
    },
  ];
  return (
    <Panel title="Participants">
      <div className="px-4 pt-3">
        <SelectField label="Status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={["active", "completed", "disqualified"]} />
        {error && <div className="mt-2"><Alert tone="error">{error}</Alert></div>}
      </div>
      <div className="mt-3">
        <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(p) => p.id} loading={list.loading} error={list.error} empty="No participants." />
        <Pager meta={list.data} onPage={setPage} />
      </div>
      {target && <DisqualifyModal campaignId={campaignId} person={target} onClose={() => setTarget(null)} onDone={(t) => { setTarget(null); onChanged(t); }} />}
    </Panel>
  );
}
