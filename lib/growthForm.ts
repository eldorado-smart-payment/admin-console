/** The campaign form: text inputs on one side, the API's campaign body on the other. */
import { isoToLocalInput, localInputToIso } from "@/lib/adsApi";
import { toNumber } from "@/lib/format";
import type { Campaign, CampaignKind } from "@/lib/growthApi";

export type CampaignForm = {
  name: string;
  objective: string;
  description: string;
  terms: string;
  owner_department: string;
  kind: CampaignKind;
  category: string;
  starts: string;
  ends: string;
  budget: string;
  max_participants: string;
  requires_opt_in: boolean;
  auto_approve_rewards: boolean;
  settlement_days: string;
  min_tier: string;
  min_account_age_days: string;
  new_customers_only: boolean;
  dormant_days: string;
  referral: {
    /** `to` empty on the last row = "and above". Each row starts where the one before ends. */
    tiers: { to: string; amount: string }[];
    referee_reward: string;
    referee_min_tier: string;
    qualifying_categories: string[];
    min_transaction_amount: string;
    qualify_within_days: string;
    max_referrals_per_referrer: string;
    max_referrer_amount_per_month: string;
    max_referrer_rewards_per_day: string;
  };
  cashback: {
    categories: string[];
    min_amount: string;
    reward_type: "fixed" | "percent";
    reward_value: string;
    max_reward: string;
    min_reward: string;
    max_rewards_per_customer: string;
    max_amount_per_customer: string;
    first_time_only: boolean;
  };
  challenge: {
    metric: string;
    target: string;
    categories: string[];
    min_amount: string;
    period: string;
    max_completions: string;
    reward_amount: string;
    badge_code: string;
  };
  leaderboard: {
    metric: string;
    registered: string;
    verified: string;
    qualified: string;
    each: string;
    categories: string[];
    min_amount: string;
    challenge_campaign_ids: number[];
    min_score: string;
    prizes: { rank_from: string; rank_to: string; amount: string; badge_code: string }[];
  };
};

/** What can still change once a campaign is approved. */
export const LIVE_FIELDS = ["description", "terms", "owner_department", "ends_at", "budget", "max_participants"] as const;

type Raw = Record<string, unknown>;
const str = (v: unknown, fallback = "") => (v === null || v === undefined ? fallback : String(v));
/** An amount for an input: "200.00" → "200", "0.00" → "" when zero means "none". */
const amt = (v: unknown, zero = "") => {
  const n = toNumber(v);
  return n === null || n === 0 ? zero : String(n);
};
const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

export function formFrom(c: Campaign | null): CampaignForm {
  const rules = (kind: CampaignKind): Raw => (c?.kind === kind ? c.rules : {});
  const ref = rules("referral");
  const cash = rules("cashback");
  const chal = rules("challenge");
  const board = rules("leaderboard");
  const points = (board.points ?? {}) as Raw;
  return {
    name: c?.name ?? "",
    objective: c?.objective ?? "",
    description: c?.description ?? "",
    terms: c?.terms ?? "",
    owner_department: c?.owner_department ?? "",
    kind: c?.kind ?? "cashback",
    category: c?.category ?? "transaction",
    starts: isoToLocalInput(c?.starts_at),
    ends: isoToLocalInput(c?.ends_at),
    budget: amt(c?.budget),
    max_participants: str(c?.max_participants),
    requires_opt_in: c?.requires_opt_in ?? false,
    auto_approve_rewards: c?.auto_approve_rewards ?? true,
    settlement_days: str(c?.settlement_days, "2"),
    min_tier: c?.eligibility?.min_tier ?? "tier1",
    min_account_age_days: str(c?.eligibility?.min_account_age_days, "0"),
    new_customers_only: c?.eligibility?.new_customers_only ?? false,
    dormant_days: str(c?.eligibility?.dormant_days),
    referral: {
      tiers: Array.isArray(ref.tiers) && ref.tiers.length
        ? (ref.tiers as Raw[]).map((t) => ({ to: str(t.to), amount: amt(t.amount, "0") }))
        : [{ to: "", amount: "" }],
      referee_reward: amt(ref.referee_reward),
      referee_min_tier: str(ref.referee_min_tier, "tier1"),
      qualifying_categories: list(ref.qualifying_categories),
      min_transaction_amount: amt(ref.min_transaction_amount),
      qualify_within_days: str(ref.qualify_within_days, "30"),
      max_referrals_per_referrer: str(ref.max_referrals_per_referrer),
      // 0 means "earn nothing this month", which is not the same as no limit.
      max_referrer_amount_per_month: amt(ref.max_referrer_amount_per_month, ref.max_referrer_amount_per_month == null ? "" : "0"),
      max_referrer_rewards_per_day: str(ref.max_referrer_rewards_per_day),
    },
    cashback: {
      categories: list(cash.categories),
      min_amount: amt(cash.min_amount),
      reward_type: cash.reward_type === "percent" ? "percent" : "fixed",
      reward_value: amt(cash.reward_value),
      max_reward: amt(cash.max_reward),
      min_reward: amt(cash.min_reward),
      max_rewards_per_customer: str(cash.max_rewards_per_customer, "1"),
      max_amount_per_customer: amt(cash.max_amount_per_customer),
      first_time_only: cash.first_time_only === true,
    },
    challenge: {
      metric: str(chal.metric, "transactions"),
      target: amt(chal.target),
      categories: list(chal.categories),
      min_amount: amt(chal.min_amount),
      period: str(chal.period, "campaign"),
      max_completions: str(chal.max_completions, "1"),
      reward_amount: amt(chal.reward_amount),
      badge_code: str(chal.badge_code),
    },
    leaderboard: {
      metric: str(board.metric, "referrals"),
      registered: str(points.registered, "1"),
      verified: str(points.verified, "2"),
      qualified: str(points.qualified, "5"),
      each: str(points.each, "1"),
      categories: list(board.categories),
      min_amount: amt(board.min_amount),
      challenge_campaign_ids: Array.isArray(board.challenge_campaign_ids) ? board.challenge_campaign_ids.map(Number) : [],
      min_score: str(board.min_score, "1"),
      prizes: Array.isArray(board.prizes) && board.prizes.length
        ? (board.prizes as Raw[]).map((p) => ({ rank_from: str(p.rank_from), rank_to: str(p.rank_to), amount: amt(p.amount), badge_code: str(p.badge_code) }))
        : [{ rank_from: "1", rank_to: "1", amount: "", badge_code: "" }],
    },
  };
}

const text = (s: string) => s.trim().replace(/,/g, "");
/** Blank means "no limit". */
const orNull = (s: string) => text(s) || null;
const or = (s: string, fallback: string) => text(s) || fallback;
const whole = (s: string) => {
  const t = text(s);
  return /^\d+$/.test(t) ? Number(t) : t;
};

/** Each tier's first referral: one after the tier before it. */
export function tierStarts(tiers: { to: string }[]): number[] {
  const starts: number[] = [];
  let next = 1;
  for (const t of tiers) {
    starts.push(next);
    next = (toNumber(text(t.to)) ?? next) + 1;
  }
  return starts;
}

export function rulesFrom(f: CampaignForm): Raw {
  if (f.kind === "referral") {
    const r = f.referral;
    const starts = tierStarts(r.tiers);
    return {
      tiers: r.tiers.map((t, i) => ({ from: starts[i], to: text(t.to) ? whole(t.to) : null, amount: text(t.amount) })),
      referee_reward: or(r.referee_reward, "0"),
      referee_min_tier: r.referee_min_tier,
      qualifying_categories: r.qualifying_categories,
      min_transaction_amount: or(r.min_transaction_amount, "0"),
      qualify_within_days: whole(or(r.qualify_within_days, "30")),
      max_referrals_per_referrer: orNull(r.max_referrals_per_referrer),
      max_referrer_amount_per_month: orNull(r.max_referrer_amount_per_month),
      max_referrer_rewards_per_day: orNull(r.max_referrer_rewards_per_day),
    };
  }
  if (f.kind === "cashback") {
    const r = f.cashback;
    return {
      categories: r.categories,
      min_amount: or(r.min_amount, "0"),
      reward_type: r.reward_type,
      reward_value: text(r.reward_value),
      // On a fixed reward the caps mean nothing, and the form doesn't show them.
      max_reward: r.reward_type === "percent" ? orNull(r.max_reward) : null,
      min_reward: r.reward_type === "percent" ? orNull(r.min_reward) : null,
      max_rewards_per_customer: whole(or(r.max_rewards_per_customer, "1")),
      max_amount_per_customer: orNull(r.max_amount_per_customer),
      first_time_only: r.first_time_only,
    };
  }
  if (f.kind === "challenge") {
    const r = f.challenge;
    const usesTransactions = r.metric !== "referrals";
    return {
      metric: r.metric,
      target: text(r.target),
      categories: usesTransactions ? r.categories : [],
      min_amount: usesTransactions ? or(r.min_amount, "0") : "0",
      period: r.metric === "consecutive_months" ? "campaign" : r.period,
      max_completions: whole(or(r.max_completions, "1")),
      reward_amount: or(r.reward_amount, "0"),
      badge_code: r.badge_code,
    };
  }
  const r = f.leaderboard;
  const byTransactions = r.metric === "transactions";
  return {
    metric: r.metric,
    points: r.metric === "referrals"
      ? { registered: whole(or(r.registered, "0")), verified: whole(or(r.verified, "0")), qualified: whole(or(r.qualified, "0")) }
      : { each: whole(or(r.each, "1")) },
    categories: byTransactions ? r.categories : [],
    min_amount: byTransactions ? or(r.min_amount, "0") : "0",
    challenge_campaign_ids: r.metric === "challenges_completed" ? r.challenge_campaign_ids : [],
    min_score: whole(or(r.min_score, "1")),
    prizes: r.prizes.map((p) => ({ rank_from: whole(p.rank_from), rank_to: whole(or(p.rank_to, p.rank_from)), amount: or(p.amount, "0"), badge_code: p.badge_code })),
  };
}

/** The least budget the server accepts: enough to pay what the campaign promises once. */
export function minimumBudget(f: CampaignForm): number {
  const n = (s: string) => toNumber(text(s)) ?? 0;
  if (f.kind === "referral") return n(f.referral.tiers[0]?.amount ?? "") + n(f.referral.referee_reward);
  if (f.kind === "cashback") return n(f.cashback.reward_type === "percent" ? f.cashback.max_reward : f.cashback.reward_value);
  if (f.kind === "challenge") return n(f.challenge.reward_amount);
  return f.leaderboard.prizes.reduce((sum, p) => sum + n(p.amount) * Math.max(0, (n(p.rank_to) || n(p.rank_from)) - n(p.rank_from) + 1), 0);
}

/** Problems worth catching before the request, keyed like the server's errors. The server checks everything again. */
export function formProblems(f: CampaignForm): Record<string, string> {
  const out: Record<string, string> = {};
  if (!f.name.trim()) out.name = "Give the campaign a name.";
  if (!f.objective.trim()) out.objective = "Say what this campaign is for.";
  if (!f.starts) out.starts_at = "Pick a start.";
  if (!f.ends) out.ends_at = "Pick an end.";
  else if (f.starts && new Date(f.ends) <= new Date(f.starts)) out.ends_at = "Must be after the start.";
  const budget = toNumber(text(f.budget));
  const least = minimumBudget(f);
  if (budget === null || budget <= 0) out.budget = "Set a budget.";
  else if (budget < least) out.budget = `Too small: this campaign needs at least ₦${least.toLocaleString("en-NG")}.`;
  if (f.kind === "cashback") {
    if (!f.cashback.categories.length) out["rules.categories"] = "Choose at least one.";
    if (!text(f.cashback.reward_value)) out["rules.reward_value"] = "Set the reward.";
    if (f.cashback.reward_type === "percent" && !text(f.cashback.max_reward)) out["rules.max_reward"] = "A percentage reward needs a cap.";
  }
  if (f.kind === "challenge") {
    if (!text(f.challenge.target)) out["rules.target"] = "Set the target.";
    if (!toNumber(text(f.challenge.reward_amount)) && !f.challenge.badge_code) out["rules.reward_amount"] = "Give a reward, a badge, or both.";
  }
  if (f.kind === "referral") {
    f.referral.tiers.forEach((t, i) => {
      if (!text(t.amount)) out[`rules.tiers[${i}].amount`] = "Required.";
      if (!text(t.to) && i !== f.referral.tiers.length - 1) out[`rules.tiers[${i}].to`] = "Only the last tier can be open-ended.";
    });
  }
  if (f.kind === "leaderboard" && !f.leaderboard.prizes.length) out["rules.prizes"] = "Add at least one prize.";
  return out;
}

/**
 * The request body. `saved` is the campaign being edited (null for a new one): its unchanged dates are
 * left out, because the inputs drop the seconds, and an approved campaign sends only what may change.
 */
export function bodyFrom(f: CampaignForm, saved: Campaign | null): Raw {
  const before = saved ? formFrom(saved) : null;
  const all: Raw = {
    name: f.name.trim(),
    objective: f.objective.trim(),
    description: f.description.trim(),
    terms: f.terms.trim(),
    owner_department: f.owner_department.trim(),
    kind: f.kind,
    category: f.category,
    starts_at: localInputToIso(f.starts),
    ends_at: localInputToIso(f.ends),
    budget: text(f.budget),
    max_participants: orNull(f.max_participants),
    requires_opt_in: f.requires_opt_in,
    auto_approve_rewards: f.auto_approve_rewards,
    settlement_days: whole(or(f.settlement_days, "0")),
    eligibility: {
      min_tier: f.min_tier,
      min_account_age_days: whole(or(f.min_account_age_days, "0")),
      new_customers_only: f.new_customers_only,
      dormant_days: orNull(f.dormant_days),
    },
    rules: rulesFrom(f),
  };
  if (!before || !saved) return all;
  delete all.kind;
  if (f.starts === before.starts) delete all.starts_at;
  if (f.ends === before.ends) delete all.ends_at;
  if (saved.status === "draft" || saved.status === "pending_approval") return all;

  const live: Raw = {};
  for (const key of LIVE_FIELDS) {
    const changed = key === "ends_at" ? f.ends !== before.ends : f[key].trim() !== before[key].trim();
    if (changed) live[key] = all[key];
  }
  return live;
}
