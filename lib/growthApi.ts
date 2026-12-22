/**
 * Growth Hub staff endpoints (growth_hub_staff_api_contract.md), under /staff/growth/:
 * campaigns, rewards, referrals, badges, customer issues, customers and the overview.
 */
import { apiClient } from "@/lib/api";
import { toQuery } from "@/lib/format";
import type { Envelope, Paginated } from "@/lib/staffApi";

type Query = Record<string, string | number | boolean | undefined | null>;
type Id = number | string;

const G = "/growth/";
const get = async <T>(path: string, q?: Query) => ((await apiClient(`${G}${path}${toQuery(q ?? {})}`, { method: "GET" })) as Envelope<T>).data;
const send = async <T>(method: string, path: string, body?: unknown) => (await apiClient(`${G}${path}`, { method, body })) as Envelope<T>;
const seg = (id: Id) => encodeURIComponent(String(id));

/** Shortest reason the server accepts. */
export const GROWTH_REASON_MIN = 3;

export type Person = { id: number; name: string; phone_number?: string | null };
export type Amount = number | string;
type Paging = { page?: number; page_size?: number };
type Dates = { start_date?: string; end_date?: string };

// ─── Campaigns ──────────────────────────────────────────────────────────────

export const CAMPAIGN_KINDS = ["referral", "cashback", "challenge", "leaderboard"] as const;
export type CampaignKind = (typeof CAMPAIGN_KINDS)[number];
export const CAMPAIGN_STATUSES = ["draft", "pending_approval", "approved", "paused", "ended", "cancelled"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];
export const CAMPAIGN_CATEGORIES = [
  "referral", "transaction", "airtime", "data", "bill_payment", "onboarding", "reactivation", "product_adoption", "seasonal", "engagement", "loyalty",
] as const;
export const TRANSACTION_CATEGORIES = [
  "bank_transfer", "p2p_transfer", "airtime", "data", "electricity", "cable_tv", "internet", "betting", "education", "other_bill", "card_funding",
] as const;

export type Eligibility = { min_tier?: string; min_account_age_days?: number; new_customers_only?: boolean; dormant_days?: number | null };
export type ReferralRules = {
  tiers: { from: number; to: number | null; amount: Amount }[];
  referee_reward: Amount;
  referee_min_tier: string;
  qualifying_categories: string[];
  min_transaction_amount: Amount;
  qualify_within_days: number;
  max_referrals_per_referrer: number | null;
  max_referrer_amount_per_month: Amount | null;
  max_referrer_rewards_per_day: number | null;
};
export type CashbackRules = {
  categories: string[];
  min_amount: Amount;
  reward_type: "fixed" | "percent";
  reward_value: Amount;
  max_reward: Amount | null;
  min_reward: Amount | null;
  max_rewards_per_customer: number;
  max_amount_per_customer: Amount | null;
  first_time_only: boolean;
};
export type ChallengeRules = {
  metric: string;
  target: Amount;
  categories: string[];
  min_amount: Amount;
  period: string;
  max_completions: number;
  reward_amount: Amount;
  badge_code: string;
};
export type Prize = { rank_from: number; rank_to: number; amount: Amount; badge_code: string };
export type LeaderboardRules = {
  metric: string;
  points: Record<string, number>;
  categories: string[];
  min_amount: Amount;
  challenge_campaign_ids: number[];
  min_score: number;
  prizes: Prize[];
};

export type Campaign = {
  id: number;
  name: string;
  description: string;
  objective: string;
  kind: CampaignKind;
  category: string;
  status: CampaignStatus;
  starts_at: string;
  ends_at: string;
  eligibility: Eligibility;
  /** Shape depends on `kind`: ReferralRules, CashbackRules, ChallengeRules or LeaderboardRules. */
  rules: Record<string, unknown>;
  budget: Amount;
  committed: Amount;
  max_participants: number | null;
  requires_opt_in: boolean;
  auto_approve_rewards: boolean;
  settlement_days: number;
  terms: string;
  owner_department: string;
  created_by: Person | null;
  submitted_at: string | null;
  approved_by: Person | null;
  approved_at: string | null;
  review_note: string;
  status_reason: string;
  finalized_at: string | null;
  created_at: string;
  updated_at: string;
};

type CountAmount = { count: number; amount: Amount };
export type CampaignReport = {
  budget: Amount;
  committed: Amount;
  budget_left: Amount;
  budget_used_pct: Amount | null;
  paid_total: Amount;
  unrecovered_total: Amount;
  rewards_by_status: Record<string, CountAmount>;
  participants: number;
  disqualified: number;
  customers_rewarded: number;
  cost_per_rewarded_customer: Amount | null;
  flagged_rewards: number;
  referrals?: { by_status: Record<string, number>; total: number; successful: number; conversion_pct: number | null; cost_per_successful: Amount | null };
  completions?: number;
  completion_rate_pct?: number | null;
  qualifying_transactions?: number;
  qualifying_value?: Amount;
};

export type Participant = {
  id: number;
  customer: Person;
  status: "active" | "completed" | "disqualified";
  joined_at: string;
  completions: number;
  disqualified_reason: string;
  updated_at: string;
};

export type LeaderboardRow = {
  rank: number;
  customer: Person;
  score: number;
  events: number;
  reached_at: string | null;
  /** While live: what this rank would win. */
  prize?: Prize | null;
  /** Once final: the winner's reward reference. */
  reward?: string | null;
  reward_status?: string | null;
};

export type CampaignFilters = Paging & Dates & { kind?: string; status?: string; category?: string; search?: string; live?: string };
const C = (id: Id, action = "") => `campaigns/${seg(id)}/${action ? `${action}/` : ""}`;

export const listCampaigns = (q: CampaignFilters = {}) => get<Paginated<Campaign>>("campaigns/", q);
export const getCampaign = (id: Id) => get<Campaign>(C(id));
export const createCampaign = (body: Record<string, unknown>) => send<Campaign>("POST", "campaigns/", body);
export const updateCampaign = (id: Id, body: Record<string, unknown>) => send<Campaign>("PATCH", C(id), body);
export const deleteCampaign = (id: Id) => send<undefined>("DELETE", C(id));
export const getCampaignReport = (id: Id) => get<CampaignReport>(C(id, "report"));
export const listParticipants = (id: Id, q: Paging & { status?: string }) => get<Paginated<Participant>>(C(id, "participants"), q);
export const getLeaderboard = (id: Id) => get<{ final: boolean; rows: LeaderboardRow[] }>(C(id, "leaderboard"));
export const disqualify = (id: Id, user_id: number, reason: string) => send<Participant>("POST", C(id, "disqualify"), { user_id, reason });
export const reinstate = (id: Id, user_id: number) => send<Participant>("POST", C(id, "reinstate"), { user_id });

export type CampaignAction = "submit" | "approve" | "reject" | "pause" | "resume" | "end" | "cancel" | "finalize";
export const runCampaignAction = (id: Id, action: CampaignAction, body: Record<string, unknown> = {}) => send<Campaign>("POST", C(id, action), body);

/** The actions the server accepts for a campaign right now. */
export function campaignActions(c: Pick<Campaign, "status" | "kind" | "ends_at" | "finalized_at">, now: number): CampaignAction[] {
  const byStatus: Record<CampaignStatus, CampaignAction[]> = {
    draft: ["submit", "cancel"],
    pending_approval: ["approve", "reject", "cancel"],
    approved: ["pause", "end", "cancel"],
    paused: ["resume", "end", "cancel"],
    ended: [],
    cancelled: [],
  };
  const actions = [...(byStatus[c.status] ?? [])];
  const ran = c.status === "approved" || c.status === "paused" || c.status === "ended";
  if (c.kind === "leaderboard" && ran && !c.finalized_at && new Date(c.ends_at).getTime() <= now) actions.unshift("finalize");
  return actions;
}

/** What an approved campaign is doing: the server keeps "approved" from approval until it ends. */
export function campaignPhase(c: Pick<Campaign, "status" | "starts_at" | "ends_at">, now: number): CampaignStatus | "scheduled" | "live" {
  if (c.status !== "approved") return c.status;
  if (new Date(c.starts_at).getTime() > now) return "scheduled";
  return new Date(c.ends_at).getTime() > now ? "live" : "ended";
}

// ─── Rewards ────────────────────────────────────────────────────────────────

export const REWARD_STATUSES = ["PENDING", "APPROVED", "CREDITED", "REDEEMED", "EXPIRED", "REJECTED", "REVERSED"] as const;
export const REWARD_KINDS = ["referrer", "referee", "campaign", "challenge", "leaderboard", "adjustment"] as const;

export type Reward = {
  id: number;
  reference: string;
  customer: Person;
  campaign: number | null;
  campaign_name: string | null;
  kind: string;
  amount: Amount;
  status: (typeof REWARD_STATUSES)[number];
  description: string;
  activity: number | null;
  referral: number | null;
  completion: number | null;
  review_required: boolean;
  risk_flags: string[];
  available_at: string | null;
  approved_by: Person | null;
  approved_at: string | null;
  credited_at: string | null;
  settlement_attempts: number;
  settlement_error: string;
  reversed_at: string | null;
  recovered_amount: Amount;
  unrecovered_amount: Amount;
  status_reason: string;
  created_at: string;
  updated_at: string;
};

export type RewardAction = "approve" | "reject" | "reverse" | "retry";
export type RewardFilters = Paging & Dates & {
  status?: string; kind?: string; campaign_id?: string; user_id?: Id; review_required?: string; flagged?: string; failed?: string; search?: string;
};
export const listRewards = (q: RewardFilters) => get<Paginated<Reward>>("rewards/", q);
export const runRewardAction = (id: Id, action: RewardAction, reason?: string) =>
  send<Reward>("POST", `rewards/${seg(id)}/${action}/`, reason === undefined ? {} : { reason });

export function rewardActions(r: Pick<Reward, "status" | "available_at">, now: number): RewardAction[] {
  if (r.status === "PENDING") return ["approve", "reject"];
  if (r.status === "APPROVED") return !r.available_at || new Date(r.available_at).getTime() <= now ? ["retry", "reject"] : ["reject"];
  if (r.status === "CREDITED") return ["reverse"];
  return [];
}

// ─── Referrals ──────────────────────────────────────────────────────────────

export const REFERRAL_STATUSES = ["PENDING", "REGISTERED", "VERIFIED", "QUALIFIED", "REWARDED", "REJECTED", "REVERSED", "EXPIRED"] as const;

export type Referral = {
  id: number;
  referrer: Person;
  referee: Person;
  code: string;
  campaign: number | null;
  campaign_name: string | null;
  status: (typeof REFERRAL_STATUSES)[number];
  registered_at: string | null;
  verified_at: string | null;
  qualified_at: string | null;
  qualifying_activity: number | null;
  expires_at: string | null;
  ip_address: string | null;
  device_id: string | null;
  risk_flags: string[];
  status_reason: string;
  updated_at: string;
  /** Detail only. */
  rewards?: Reward[];
};

export type ReferralFilters = Paging & Dates & { status?: string; referrer_id?: Id; referee_id?: Id; campaign_id?: string; flagged?: string; code?: string };
export const listReferrals = (q: ReferralFilters) => get<Paginated<Referral>>("referrals/", q);
export const getReferral = (id: Id) => get<Referral>(`referrals/${seg(id)}/`);
export const rejectReferral = (id: Id, reason: string) => send<Referral>("POST", `referrals/${seg(id)}/reject/`, { reason });

// ─── Badges ─────────────────────────────────────────────────────────────────

export const BADGE_METRICS = ["manual", "successful_transactions", "qualified_referrals", "challenges_completed", "active_months"] as const;

export type BadgeInput = {
  code: string;
  name: string;
  description: string;
  recognition: string;
  icon_url: string;
  benefits: string;
  metric: string;
  threshold: number;
  is_active: boolean;
  sort_order: number;
};
export type Badge = BadgeInput & { id: number; created_at: string; updated_at: string; /** List only. */ holders?: number };
export type HeldBadge = { id: number; customer: Person; badge: string; awarded_at: string; note: string; revoked_at: string | null; revoked_reason: string };

export const listBadges = () => get<Badge[]>("badges/");
export const getBadge = (id: Id) => get<Badge>(`badges/${seg(id)}/`);
export const createBadge = (body: BadgeInput) => send<Badge>("POST", "badges/", body);
export const updateBadge = (id: Id, body: Partial<BadgeInput>) => send<Badge>("PATCH", `badges/${seg(id)}/`, body);
export const deleteBadge = (id: Id) => send<undefined>("DELETE", `badges/${seg(id)}/`);
export const listHolders = (id: Id, q: Paging & { active?: string }) => get<Paginated<HeldBadge>>(`badges/${seg(id)}/holders/`, q);
export const awardBadge = (id: Id, user_id: number, note: string) => send<HeldBadge>("POST", `badges/${seg(id)}/award/`, { user_id, note });
export const revokeBadge = (id: Id, user_id: number, reason: string) => send<HeldBadge>("POST", `badges/${seg(id)}/revoke/`, { user_id, reason });

// ─── Issues ─────────────────────────────────────────────────────────────────

export const ISSUE_STATUSES = ["open", "in_review", "resolved", "rejected"] as const;
export const ISSUE_TYPES = ["missing_reward", "wrong_amount", "settlement", "referral", "challenge", "leaderboard", "other"] as const;

export type Issue = {
  id: number;
  customer: Person;
  type: string;
  message: string;
  /** The reward's reference, e.g. "GRW2612…". */
  reward: string | null;
  campaign: number | null;
  status: (typeof ISSUE_STATUSES)[number];
  resolution: string;
  handled_by: Person | null;
  created_at: string;
  updated_at: string;
};
export type IssueFilters = Paging & Dates & { status?: string; type?: string; user_id?: Id; campaign_id?: string };
export const listIssues = (q: IssueFilters) => get<Paginated<Issue>>("issues/", q);
export const updateIssue = (id: Id, body: { status: string; resolution: string }) => send<Issue>("PATCH", `issues/${seg(id)}/`, body);

// ─── Customers ──────────────────────────────────────────────────────────────

export type GrowthCustomer = {
  customer: Person;
  profile: { leaderboard_visible: boolean; display_name: string; public_recognition: boolean; suspended: boolean; suspended_reason: string };
  referral_code: string | null;
  referred_by: Referral | null;
  referrals: { total: number; by_status: Record<string, number>; successful: number; earned_total: Amount };
  rewards: { earned_total: Amount; pending_total: Amount; rewards_count: number };
  badges: HeldBadge[];
  participations: number;
  open_issues: number;
};
export const getGrowthCustomer = (id: Id) => get<GrowthCustomer>(`customers/${seg(id)}/`);
export const suspendCustomer = (id: Id, reason: string) => send<{ rewards_held: number }>("POST", `customers/${seg(id)}/suspend/`, { reason });
export const unsuspendCustomer = (id: Id, reason: string) => send<undefined>("POST", `customers/${seg(id)}/unsuspend/`, { reason });

// ─── Overview ───────────────────────────────────────────────────────────────

export type GrowthOverview = {
  referrals: {
    by_status: Record<string, number>;
    total: number;
    successful: number;
    kyc_completion_pct: number | null;
    conversion_pct: number | null;
    cost_per_successful: Amount | null;
    flagged: number;
  };
  rewards: {
    by_status: Record<string, CountAmount>;
    paid_by_kind: Record<string, CountAmount>;
    awaiting_review: number;
    failed_settlements: number;
    unrecovered_total: Amount;
  };
  campaigns: {
    live: { id: number; name: string; kind: string; budget: Amount; committed: Amount; ends_at: string }[];
    awaiting_approval: number;
  };
  challenges_completed: number;
  participants: number;
  badges_awarded: number;
  open_issues: number;
  suspended_customers: number;
};
export const getGrowthOverview = (q: Dates = {}) => get<GrowthOverview>("overview/", q);

/** Growth Hub settings, edited through the ordinary configuration endpoints. */
export const GROWTH_SETTINGS = ["GROWTH_HUB_ENABLED", "GROWTH_REFERRAL_APPLY_DAYS", "GROWTH_SELF_APPROVAL_LIMIT", "GROWTH_REWARDS_PER_DAY_REVIEW"] as const;
