"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { fieldErrors } from "@/components/ads/parts";
import { Check, FormSection, KIND_LABEL, categoryLabel, optionsOf, useWrite } from "@/components/growth/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, Field, btnLink, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { formatMoney, labelize } from "@/lib/format";
import {
  CAMPAIGN_CATEGORIES, CAMPAIGN_KINDS, TRANSACTION_CATEGORIES, createCampaign, listBadges, listCampaigns, updateCampaign, type Campaign, type CampaignKind,
} from "@/lib/growthApi";
import { bodyFrom, formFrom, formProblems, minimumBudget, tierStarts, type CampaignForm as Form } from "@/lib/growthForm";
import { useApi } from "@/lib/useApi";

const KIND_TEXT: Record<CampaignKind, { icon: string; text: string }> = {
  referral: { icon: "group_add", text: "Pay customers for bringing in new ones" },
  cashback: { icon: "savings", text: "Give money back on chosen transactions" },
  challenge: { icon: "flag", text: "Reward customers who reach a target" },
  leaderboard: { icon: "leaderboard", text: "Rank customers and give prizes to the top" },
};
const TIERS = [
  { value: "tier0", label: "Any customer" },
  { value: "tier1", label: "Tier 1 and above" },
  { value: "tier2", label: "Tier 2 and above" },
  { value: "tier3", label: "Tier 3" },
];
const CHALLENGE_METRICS = [
  { value: "transactions", label: "Number of transactions" },
  { value: "amount", label: "Total amount spent" },
  { value: "distinct_categories", label: "Different services used" },
  { value: "referrals", label: "Successful referrals" },
  { value: "consecutive_months", label: "Active months in a row" },
];
const LEADERBOARD_METRICS = [
  { value: "referrals", label: "Referrals" },
  { value: "challenges_completed", label: "Challenges completed" },
  { value: "transactions", label: "Number of transactions" },
];

type Errors = Record<string, string>;

function Input({ label, name, value, onChange, errors, hint, type = "text", disabled, unit }: {
  label: string;
  /** The API field this input fills; errors are looked up by it. */
  name: string;
  value: string;
  onChange: (v: string) => void;
  errors: Errors;
  hint?: ReactNode;
  type?: "text" | "money" | "number" | "datetime-local";
  disabled?: boolean;
  unit?: string;
}) {
  const suffix = unit ?? (type === "money" ? "₦" : undefined);
  return (
    <Field label={label} hint={errors[name] ? <span className="text-error">{errors[name]}</span> : hint}>
      <span className="relative block">
        <input
          className={`${inputCls} ${suffix ? "pr-8" : ""} ${errors[name] ? "border-error" : ""}`}
          type={type === "datetime-local" ? type : "text"}
          inputMode={type === "money" ? "decimal" : type === "number" ? "numeric" : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        />
        {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-outline">{suffix}</span>}
      </span>
    </Field>
  );
}

function Select({ label, name, value, onChange, options, errors, disabled, hint }: {
  label: string; name: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; errors: Errors; disabled?: boolean; hint?: ReactNode;
}) {
  return (
    <Field label={label} hint={errors[name] ? <span className="text-error">{errors[name]}</span> : hint}>
      <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Field>
  );
}

function Categories({ label, name, value, onChange, errors, hint }: { label: string; name: string; value: string[]; onChange: (v: string[]) => void; errors: Errors; hint?: string }) {
  return (
    <div role="group" aria-label={label}>
      <p className="text-[10px] font-bold text-outline uppercase mb-1">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {TRANSACTION_CATEGORIES.map((c) => {
          const on = value.includes(c);
          return (
            <button
              key={c}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((v) => v !== c) : [...value, c])}
              className={`px-2.5 py-1 rounded-full text-[12px] font-bold border transition-colors ${on ? "bg-primary text-on-primary border-primary" : "border-outline-variant text-on-surface-variant hover:border-primary"}`}
            >
              {categoryLabel(c)}
            </button>
          );
        })}
      </div>
      <p className={`text-[11px] mt-1 ${errors[name] ? "text-error" : "text-outline"}`}>{errors[name] ?? hint}</p>
    </div>
  );
}

const grid = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3 items-start";

/** Create a campaign, or edit one. Once approved, only a few fields can change. */
export function CampaignForm({ campaign }: { campaign: Campaign | null }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => formFrom(campaign));
  const [problems, setProblems] = useState<Errors>({});
  const { busy, error, failure, run } = useWrite();
  const locked = !!campaign && campaign.status !== "draft" && campaign.status !== "pending_approval";
  const errors: Errors = { ...fieldErrors(failure), ...problems };
  const shownElsewhere = Object.keys(errors).length > 0;

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setRule = <K extends CampaignKind>(kind: K, patch: Partial<Form[K]>) => setForm((f) => ({ ...f, [kind]: { ...f[kind], ...patch } }));
  const badges = useApi(() => listBadges(), "growth-badges");
  const least = minimumBudget(form);

  const save = async () => {
    // An approved campaign's rules can't change here, so only the server judges its budget.
    const found = locked ? {} : formProblems(form);
    setProblems(found);
    if (Object.keys(found).length) return;
    const body = bodyFrom(form, campaign);
    if (campaign && Object.keys(body).length === 0) return router.push(`/growth/campaigns/${campaign.id}`);
    const res = await run(() => (campaign ? updateCampaign(campaign.id, body) : createCampaign(body)), "Couldn't save the campaign");
    if (res) router.push(`/growth/campaigns/${res.data.id}`);
  };

  return (
    <div className="space-y-4 max-w-5xl">
      {campaign?.status === "pending_approval" && <Alert tone="warning">This campaign is awaiting approval. Saving a change sends it back to draft, and it must be submitted again.</Alert>}
      {locked && <Alert tone="info">This campaign has been approved, so what customers were promised is fixed. You can change its description, terms, department, end date, budget and participant limit.</Alert>}

      {!locked && (
        <FormSection title="Type of campaign" hint={campaign ? "The type can't change after the campaign is created." : undefined}>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {CAMPAIGN_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                disabled={!!campaign}
                aria-pressed={form.kind === k}
                onClick={() => setForm((f) => ({ ...f, kind: k, category: k === "referral" ? "referral" : f.category === "referral" ? "transaction" : f.category }))}
                className={`text-left rounded-xl border p-3 transition-colors ${form.kind === k ? "border-primary bg-primary/5" : "border-outline-variant enabled:hover:border-secondary disabled:opacity-40"}`}
              >
                <Icon name={KIND_TEXT[k].icon} className="text-secondary" />
                <span className="block font-bold text-primary text-body-sm">{KIND_LABEL[k]}</span>
                <span className="block text-[12px] text-on-surface-variant">{KIND_TEXT[k].text}</span>
              </button>
            ))}
          </div>
        </FormSection>
      )}

      <FormSection title="About">
        {!locked && (
          <div className={grid}>
            <Input label="Name" name="name" value={form.name} onChange={(v) => set("name", v)} errors={errors} hint="Customers see this." />
            <Select label="Category" name="category" value={form.category} onChange={(v) => set("category", v)} options={optionsOf(CAMPAIGN_CATEGORIES)} errors={errors} />
            <Input label="Objective" name="objective" value={form.objective} onChange={(v) => set("objective", v)} errors={errors} hint="For staff: the business result you want." />
          </div>
        )}
        <Field label="Description" hint="Customers see this.">
          <textarea className={`${inputCls} min-h-16`} value={form.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <Field label="Terms" hint="Customers see this.">
          <textarea className={`${inputCls} min-h-24`} value={form.terms} onChange={(e) => set("terms", e.target.value)} />
        </Field>
        <div className={grid}>
          <Input label="Owner department" name="owner_department" value={form.owner_department} onChange={(v) => set("owner_department", v)} errors={errors} />
        </div>
      </FormSection>

      <FormSection title="Dates and budget">
        <div className={grid}>
          {!locked && <Input label="Starts" name="starts_at" type="datetime-local" value={form.starts} onChange={(v) => set("starts", v)} errors={errors} hint="Your local time." />}
          <Input label="Ends" name="ends_at" type="datetime-local" value={form.ends} onChange={(v) => set("ends", v)} errors={errors} hint="Your local time." />
          <Input
            label="Budget" name="budget" type="money" value={form.budget} onChange={(v) => set("budget", v)} errors={errors}
            hint={locked ? `Can't go below the ${formatMoney(campaign?.committed)} already committed.` : least > 0 ? `At least ${formatMoney(least)} for these rewards. No reward is created past the budget.` : "No reward is created past the budget."}
          />
          <Input label="Most participants" name="max_participants" type="number" value={form.max_participants} onChange={(v) => set("max_participants", v)} errors={errors} hint="Blank for no limit." />
          {!locked && <Input label="Hold rewards for" name="settlement_days" type="number" unit="days" value={form.settlement_days} onChange={(v) => set("settlement_days", v)} errors={errors} hint="Time to catch reversals before paying." />}
        </div>
        {!locked && (
          <>
            <Check checked={form.auto_approve_rewards} onChange={(v) => set("auto_approve_rewards", v)} label="Approve rewards automatically" hint="Rewards with a fraud flag still wait for review. Untick to review every reward." />
            <Check checked={form.requires_opt_in} onChange={(v) => set("requires_opt_in", v)} label="Customers must join first" hint="Otherwise everyone eligible takes part." />
          </>
        )}
      </FormSection>

      {!locked && (
        <>
          <FormSection title="Who can take part" hint="Staff accounts, restricted customers and customers suspended from the Growth Hub never qualify.">
            <div className={grid}>
              <Select label="Account tier" name="eligibility.min_tier" value={form.min_tier} onChange={(v) => set("min_tier", v)} options={TIERS} errors={errors} />
              <Input label="Account at least" name="eligibility.min_account_age_days" type="number" unit="days" value={form.min_account_age_days} onChange={(v) => set("min_account_age_days", v)} errors={errors} />
              <Input label="No activity for" name="eligibility.dormant_days" type="number" unit="days" value={form.dormant_days} onChange={(v) => set("dormant_days", v)} errors={errors} hint="Only customers inactive this long before the start. Blank for everyone." />
            </div>
            <Check checked={form.new_customers_only} onChange={(v) => set("new_customers_only", v)} label="New customers only" hint="They joined after the campaign started." />
          </FormSection>
          <FormSection title={`${KIND_LABEL[form.kind]} rules`} hint={form.kind === "referral" ? "Keep one referral programme live at a time: when several are, only the one that started first is used." : undefined}>
            {form.kind === "referral" && <ReferralFields value={form.referral} set={(p) => setRule("referral", p)} errors={errors} />}
            {form.kind === "cashback" && <CashbackFields value={form.cashback} set={(p) => setRule("cashback", p)} errors={errors} />}
            {form.kind === "challenge" && <ChallengeFields value={form.challenge} set={(p) => setRule("challenge", p)} errors={errors} badges={badges.data ?? []} />}
            {form.kind === "leaderboard" && <LeaderboardFields value={form.leaderboard} set={(p) => setRule("leaderboard", p)} errors={errors} badges={badges.data ?? []} />}
          </FormSection>
        </>
      )}

      {(error || shownElsewhere) && (
        <Alert tone="error">
          {shownElsewhere ? (
            <>
              <p>Not saved. Fix these first:</p>
              <ul className="list-disc pl-5">{Object.entries(errors).map(([k, v]) => <li key={k}>{labelize(k.replace(/^(rules|eligibility)\./, "").replace(/\[(\d+)\]\.?/g, (_, i) => ` ${Number(i) + 1} `))}: {v}</li>)}</ul>
            </>
          ) : error}
        </Alert>
      )}
      <div className="flex justify-end gap-2">
        <Link className={btnSecondary} href={campaign ? `/growth/campaigns/${campaign.id}` : "/growth/campaigns"}>Cancel</Link>
        <button className={btnPrimary} onClick={save} disabled={busy}>{busy ? "Saving…" : campaign ? "Save changes" : "Save as draft"}</button>
      </div>
    </div>
  );
}

type RuleProps<K extends CampaignKind> = { value: Form[K]; set: (patch: Partial<Form[K]>) => void; errors: Errors };
type BadgeOption = { code: string; name: string; is_active: boolean };

function BadgeSelect({ value, onChange, badges, errors, name }: { value: string; onChange: (v: string) => void; badges: BadgeOption[]; errors: Errors; name: string }) {
  const options = [
    { value: "", label: "No badge" },
    ...badges.map((b) => ({ value: b.code, label: b.is_active ? b.name : `${b.name} (switched off)` })),
    // Keep a saved code selectable even when the badge list can't be read.
    ...(value && !badges.some((b) => b.code === value) ? [{ value, label: value }] : []),
  ];
  return <Select label="Badge" name={name} value={value} onChange={onChange} options={options} errors={errors} />;
}

function ReferralFields({ value: r, set, errors }: RuleProps<"referral">) {
  const starts = tierStarts(r.tiers);
  const setTier = (i: number, patch: Partial<Form["referral"]["tiers"][number]>) => set({ tiers: r.tiers.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  return (
    <>
      <div className="space-y-2">
        <p className="text-[10px] font-bold text-outline uppercase">Referrer&apos;s reward per successful referral</p>
        {errors["rules.tiers"] && <p className="text-[11px] text-error">{errors["rules.tiers"]}</p>}
        {r.tiers.map((t, i) => (
          <div key={i} className="grid grid-cols-[5.5rem_1fr_1fr_2rem] gap-2 items-start">
            <p className="text-body-sm pt-6">From no. <b>{starts[i]}</b></p>
            <Input label="To" name={`rules.tiers[${i}].to`} type="number" value={t.to} onChange={(v) => setTier(i, { to: v })} errors={errors} hint={i === r.tiers.length - 1 ? "Blank: and above" : undefined} />
            <Input label="Reward each" name={`rules.tiers[${i}].amount`} type="money" value={t.amount} onChange={(v) => setTier(i, { amount: v })} errors={errors} />
            {r.tiers.length > 1 && (
              <button type="button" aria-label={`Remove tier ${i + 1}`} className="pt-6 text-outline hover:text-error" onClick={() => set({ tiers: r.tiers.filter((_, j) => j !== i) })}><Icon name="delete" className="text-[18px]" /></button>
            )}
          </div>
        ))}
        <button type="button" className={btnLink} onClick={() => set({ tiers: [...r.tiers, { to: "", amount: "" }] })}>Add a tier</button>
      </div>
      <Categories label="Qualifying transactions" name="rules.qualifying_categories" value={r.qualifying_categories} onChange={(v) => set({ qualifying_categories: v })} errors={errors} hint="The new customer must make one of these. None selected means any." />
      <div className={grid}>
        <Input label="New customer's reward" name="rules.referee_reward" type="money" value={r.referee_reward} onChange={(v) => set({ referee_reward: v })} errors={errors} hint="Blank for none." />
        <Select label="New customer must reach" name="rules.referee_min_tier" value={r.referee_min_tier} onChange={(v) => set({ referee_min_tier: v })} options={TIERS} errors={errors} />
        <Input label="Smallest transaction" name="rules.min_transaction_amount" type="money" value={r.min_transaction_amount} onChange={(v) => set({ min_transaction_amount: v })} errors={errors} />
        <Input label="Qualify within" name="rules.qualify_within_days" type="number" unit="days" value={r.qualify_within_days} onChange={(v) => set({ qualify_within_days: v })} errors={errors} />
        <Input label="Most referrals per referrer" name="rules.max_referrals_per_referrer" type="number" value={r.max_referrals_per_referrer} onChange={(v) => set({ max_referrals_per_referrer: v })} errors={errors} hint="Blank for no limit." />
        <Input label="Most a referrer earns a month" name="rules.max_referrer_amount_per_month" type="money" value={r.max_referrer_amount_per_month} onChange={(v) => set({ max_referrer_amount_per_month: v })} errors={errors} hint="Blank for no limit." />
        <Input label="Most rewards a day" name="rules.max_referrer_rewards_per_day" type="number" value={r.max_referrer_rewards_per_day} onChange={(v) => set({ max_referrer_rewards_per_day: v })} errors={errors} hint="Blank for no limit." />
      </div>
    </>
  );
}

function CashbackFields({ value: r, set, errors }: RuleProps<"cashback">) {
  const percent = r.reward_type === "percent";
  return (
    <>
      <Categories label="Transactions that earn cashback" name="rules.categories" value={r.categories} onChange={(v) => set({ categories: v })} errors={errors} hint="Choose at least one." />
      <div className={grid}>
        <Select label="Reward type" name="rules.reward_type" value={r.reward_type} onChange={(v) => set({ reward_type: v === "percent" ? "percent" : "fixed" })} options={[{ value: "fixed", label: "Fixed amount" }, { value: "percent", label: "Percentage" }]} errors={errors} />
        <Input label="Reward" name="rules.reward_value" type="money" unit={percent ? "%" : "₦"} value={r.reward_value} onChange={(v) => set({ reward_value: v })} errors={errors} />
        <Input label="Smallest transaction" name="rules.min_amount" type="money" value={r.min_amount} onChange={(v) => set({ min_amount: v })} errors={errors} />
        {percent && <Input label="Most per reward" name="rules.max_reward" type="money" value={r.max_reward} onChange={(v) => set({ max_reward: v })} errors={errors} hint="Required for a percentage." />}
        {percent && <Input label="Least per reward" name="rules.min_reward" type="money" value={r.min_reward} onChange={(v) => set({ min_reward: v })} errors={errors} hint="Blank for none." />}
        <Input label="Rewards per customer" name="rules.max_rewards_per_customer" type="number" value={r.max_rewards_per_customer} onChange={(v) => set({ max_rewards_per_customer: v })} errors={errors} />
        <Input label="Most a customer earns" name="rules.max_amount_per_customer" type="money" value={r.max_amount_per_customer} onChange={(v) => set({ max_amount_per_customer: v })} errors={errors} hint="Blank for no limit." />
      </div>
      <Check checked={r.first_time_only} onChange={(v) => set({ first_time_only: v })} label="First use only" hint="Only a customer's first ever use of the service earns." />
    </>
  );
}

function ChallengeFields({ value: r, set, errors, badges }: RuleProps<"challenge"> & { badges: BadgeOption[] }) {
  const months = r.metric === "consecutive_months";
  return (
    <>
      <div className={grid}>
        <Select label="Customers must reach" name="rules.metric" value={r.metric} onChange={(v) => set({ metric: v })} options={CHALLENGE_METRICS} errors={errors} />
        <Input label="Target" name="rules.target" type={r.metric === "amount" ? "money" : "number"} value={r.target} onChange={(v) => set({ target: v })} errors={errors} />
        <Select label="Counted over" name="rules.period" value={months ? "campaign" : r.period} onChange={(v) => set({ period: v })} disabled={months} errors={errors}
          options={[{ value: "campaign", label: "The whole campaign" }, { value: "daily", label: "Each day" }, { value: "weekly", label: "Each week" }, { value: "monthly", label: "Each month" }]} />
        <Input label="Times a customer can complete it" name="rules.max_completions" type="number" value={r.max_completions} onChange={(v) => set({ max_completions: v })} errors={errors} />
        <Input label="Reward" name="rules.reward_amount" type="money" value={r.reward_amount} onChange={(v) => set({ reward_amount: v })} errors={errors} hint="Give a reward, a badge, or both." />
        <BadgeSelect value={r.badge_code} onChange={(v) => set({ badge_code: v })} badges={badges} errors={errors} name="rules.badge_code" />
        {r.metric !== "referrals" && <Input label="Smallest transaction" name="rules.min_amount" type="money" value={r.min_amount} onChange={(v) => set({ min_amount: v })} errors={errors} />}
      </div>
      {r.metric !== "referrals" && <Categories label="Transactions that count" name="rules.categories" value={r.categories} onChange={(v) => set({ categories: v })} errors={errors} hint="None selected means any." />}
    </>
  );
}

function LeaderboardFields({ value: r, set, errors, badges }: RuleProps<"leaderboard"> & { badges: BadgeOption[] }) {
  const byChallenges = r.metric === "challenges_completed";
  const challenges = useApi(() => listCampaigns({ kind: "challenge", page_size: 100 }), byChallenges ? "growth-challenge-options" : null);
  const setPrize = (i: number, patch: Partial<Form["leaderboard"]["prizes"][number]>) => set({ prizes: r.prizes.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const addPrize = () => {
    const last = r.prizes[r.prizes.length - 1];
    const next = String((Number(last?.rank_to || last?.rank_from) || 0) + 1);
    set({ prizes: [...r.prizes, { rank_from: next, rank_to: next, amount: "", badge_code: "" }] });
  };
  return (
    <>
      <div className={grid}>
        <Select label="Rank customers by" name="rules.metric" value={r.metric} onChange={(v) => set({ metric: v })} options={LEADERBOARD_METRICS} errors={errors} hint="Amount spent can't be used on its own." />
        {r.metric === "referrals" ? (
          <>
            <Input label="Points: registered" name="rules.points.registered" type="number" value={r.registered} onChange={(v) => set({ registered: v })} errors={errors} hint="A referral scores once, at the furthest stage it reached." />
            <Input label="Points: KYC verified" name="rules.points.verified" type="number" value={r.verified} onChange={(v) => set({ verified: v })} errors={errors} />
            <Input label="Points: qualified" name="rules.points.qualified" type="number" value={r.qualified} onChange={(v) => set({ qualified: v })} errors={errors} />
          </>
        ) : (
          <Input label="Points each" name="rules.points.each" type="number" value={r.each} onChange={(v) => set({ each: v })} errors={errors} />
        )}
        <Input label="Lowest score to be ranked" name="rules.min_score" type="number" value={r.min_score} onChange={(v) => set({ min_score: v })} errors={errors} />
        {r.metric === "transactions" && <Input label="Smallest transaction" name="rules.min_amount" type="money" value={r.min_amount} onChange={(v) => set({ min_amount: v })} errors={errors} />}
      </div>
      {r.metric === "transactions" && <Categories label="Transactions that count" name="rules.categories" value={r.categories} onChange={(v) => set({ categories: v })} errors={errors} hint="None selected means any." />}
      {byChallenges && (
        <div>
          <p className="text-[10px] font-bold text-outline uppercase mb-1">Challenges that count</p>
          {challenges.error && <Alert tone="error">{challenges.error}</Alert>}
          <div className="space-y-1">
            {(challenges.data?.data ?? []).map((c) => (
              <Check key={c.id} label={c.name} checked={r.challenge_campaign_ids.includes(c.id)}
                onChange={(on) => set({ challenge_campaign_ids: on ? [...r.challenge_campaign_ids, c.id] : r.challenge_campaign_ids.filter((x) => x !== c.id) })} />
            ))}
          </div>
          <p className="text-[11px] text-outline mt-1">None selected means every challenge.</p>
        </div>
      )}
      <div className="space-y-2">
        <p className="text-[10px] font-bold text-outline uppercase">Prizes</p>
        {errors["rules.prizes"] && <p className="text-[11px] text-error">{errors["rules.prizes"]}</p>}
        {r.prizes.map((p, i) => (
          <div key={i} className="grid grid-cols-2 sm:grid-cols-[6rem_6rem_1fr_1fr_2rem] gap-2 items-start">
            <Input label="From rank" name={`rules.prizes[${i}].rank_from`} type="number" value={p.rank_from} onChange={(v) => setPrize(i, { rank_from: v })} errors={errors} />
            <Input label="To rank" name={`rules.prizes[${i}].rank_to`} type="number" value={p.rank_to} onChange={(v) => setPrize(i, { rank_to: v })} errors={errors} />
            <Input label="Prize for each" name={`rules.prizes[${i}].amount`} type="money" value={p.amount} onChange={(v) => setPrize(i, { amount: v })} errors={errors} />
            <BadgeSelect value={p.badge_code} onChange={(v) => setPrize(i, { badge_code: v })} badges={badges} errors={errors} name={`rules.prizes[${i}].badge_code`} />
            {r.prizes.length > 1 && (
              <button type="button" aria-label={`Remove prize ${i + 1}`} className="sm:pt-6 text-outline hover:text-error" onClick={() => set({ prizes: r.prizes.filter((_, j) => j !== i) })}><Icon name="delete" className="text-[18px]" /></button>
            )}
          </div>
        ))}
        <button type="button" className={btnLink} onClick={addPrize}>Add a prize</button>
      </div>
    </>
  );
}
