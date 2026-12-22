import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const route = { params: {} as Record<string, string>, query: "" };
const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({
  useParams: () => route.params,
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(route.query),
  usePathname: () => "/growth",
}));
vi.mock("@/components/AuthContext", () => ({ useAuth: () => ({ user: { email: "ada@eldoradosp.com" }, logout: vi.fn() }) }));

import CampaignPage from "@/app/(main)/growth/campaigns/[id]/page";
import NewCampaignPage from "@/app/(main)/growth/campaigns/new/page";
import GrowthLayout from "@/app/(main)/growth/layout";
import GrowthOverviewPage from "@/app/(main)/growth/page";
import RewardsPage from "@/app/(main)/growth/rewards/page";
import { clearAccess } from "@/lib/access";
import { campaignActions, campaignPhase, rewardActions, type Campaign, type Reward } from "@/lib/growthApi";
import { bodyFrom, formFrom, formProblems, minimumBudget, tierStarts } from "@/lib/growthForm";
import { clearApiCache } from "@/lib/useApi";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const page = <T,>(data: T[]) => ({ message: "ok", data: { data, count: data.length, currentPage: 1, totalPages: 1, nextPage: null, previousPage: null } });
const calls: { url: string; method: string; body: unknown }[] = [];
type Handler = (url: string, method: string) => Response | undefined;
let handler: Handler = () => undefined;

const NOW = Date.now();
const day = (n: number) => new Date(NOW + n * 864e5).toISOString();
const campaign = (extra: Partial<Campaign> = {}): Campaign => ({
  id: 3, name: "Airtime Week", description: "", objective: "Grow airtime", kind: "cashback", category: "airtime", status: "approved",
  starts_at: day(-1), ends_at: day(5), eligibility: { min_tier: "tier1", min_account_age_days: 0, new_customers_only: false, dormant_days: null },
  rules: { categories: ["airtime"], min_amount: "100.00", reward_type: "percent", reward_value: "5.00", max_reward: "50.00", min_reward: null, max_rewards_per_customer: 2, max_amount_per_customer: null, first_time_only: false },
  budget: "500000.00", committed: "1200.00", max_participants: null, requires_opt_in: false, auto_approve_rewards: true, settlement_days: 2, terms: "T", owner_department: "Growth",
  created_by: { id: 1, name: "Ada" }, submitted_at: null, approved_by: null, approved_at: null, review_note: "", status_reason: "", finalized_at: null, created_at: day(-2), updated_at: day(-2), ...extra,
});
const reward = (extra: Partial<Reward> = {}): Reward => ({
  id: 21, reference: "GRW1", customer: { id: 9, name: "Bola Ade", phone_number: "234800" }, campaign: 3, campaign_name: "Airtime Week", kind: "campaign", amount: "200.00", status: "PENDING",
  description: "", activity: 1, referral: null, completion: null, review_required: true, risk_flags: ["shared_device"], available_at: day(-1), approved_by: null, approved_at: null, credited_at: null,
  settlement_attempts: 0, settlement_error: "", reversed_at: null, recovered_amount: 0, unrecovered_amount: 0, status_reason: "", created_at: day(-1), updated_at: day(-1), ...extra,
});

beforeEach(() => {
  clearApiCache();
  clearAccess();
  calls.length = 0;
  route.params = {};
  route.query = "";
  vi.stubGlobal("fetch", vi.fn(async (u: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    calls.push({ url: String(u), method, body: init.body ? JSON.parse(String(init.body)) : undefined });
    return handler(String(u), method) ?? json(200, page([]));
  }));
});
afterEach(() => {
  cleanup();
  clearAccess();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  handler = () => undefined;
});
const writes = () => calls.filter((c) => c.method !== "GET");

describe("campaign form", () => {
  it("keeps every saved rule when nothing is edited", () => {
    const board = campaign({
      kind: "leaderboard", status: "draft",
      rules: { metric: "referrals", points: { registered: 0, verified: 2, qualified: 5 }, categories: [], min_amount: "0.00", challenge_campaign_ids: [], min_score: 3, prizes: [{ rank_from: 1, rank_to: 3, amount: "5000.00", badge_code: "top" }] },
    });
    const body = bodyFrom(formFrom(board), board);
    expect(body.rules).toEqual({ metric: "referrals", points: { registered: 0, verified: 2, qualified: 5 }, categories: [], min_amount: "0", challenge_campaign_ids: [], min_score: 3, prizes: [{ rank_from: 1, rank_to: 3, amount: "5000", badge_code: "top" }] });
    // Unchanged dates are left out: the inputs would drop their seconds. The kind can't be sent at all.
    expect(body).not.toHaveProperty("starts_at");
    expect(body).not.toHaveProperty("kind");
  });

  it("sends only what changed once a campaign is approved", () => {
    const c = campaign();
    expect(bodyFrom(formFrom(c), c)).toEqual({});
    expect(bodyFrom({ ...formFrom(c), budget: "600,000", terms: "New" }, c)).toEqual({ budget: "600000", terms: "New" });
  });

  it("makes referral tiers follow on from each other", () => {
    expect(tierStarts([{ to: "5" }, { to: "10" }, { to: "" }])).toEqual([1, 6, 11]);
    const f = { ...formFrom(null), kind: "referral" as const };
    f.referral = { ...f.referral, tiers: [{ to: "5", amount: "200" }, { to: "", amount: "300" }] };
    expect((bodyFrom(f, null).rules as { tiers: unknown }).tiers).toEqual([{ from: 1, to: 5, amount: "200" }, { from: 6, to: null, amount: "300" }]);
  });

  it("needs a budget that covers every leaderboard prize", () => {
    const f = { ...formFrom(null), kind: "leaderboard" as const, budget: "9000" };
    f.leaderboard = { ...f.leaderboard, prizes: [{ rank_from: "1", rank_to: "1", amount: "5000", badge_code: "" }, { rank_from: "2", rank_to: "4", amount: "2000", badge_code: "" }] };
    expect(minimumBudget(f)).toBe(11000);
    expect(formProblems(f).budget).toContain("11,000");
  });

  it("doesn't send a form with problems, and lists them", async () => {
    await act(async () => { render(<NewCampaignPage />); });
    fireEvent.click(screen.getByRole("button", { name: "Save as draft" }));
    expect(screen.getByText(/Not saved/)).toBeTruthy();
    expect(screen.getAllByText(/Give the campaign a name/).length).toBeGreaterThan(0);
    expect(writes()).toHaveLength(0);
  });
});

describe("what can be done, by status", () => {
  it("follows the campaign workflow", () => {
    expect(campaignActions(campaign({ status: "draft" }), NOW)).toEqual(["submit", "cancel"]);
    expect(campaignActions(campaign({ status: "pending_approval" }), NOW)).toEqual(["approve", "reject", "cancel"]);
    expect(campaignActions(campaign(), NOW)).toEqual(["pause", "end", "cancel"]);
    expect(campaignActions(campaign({ status: "cancelled" }), NOW)).toEqual([]);
    const over = campaign({ kind: "leaderboard", status: "ended", ends_at: day(-1) });
    expect(campaignActions(over, NOW)).toEqual(["finalize"]);
    expect(campaignActions({ ...over, finalized_at: day(0) }, NOW)).toEqual([]);
  });
  it("tells scheduled from live", () => {
    expect(campaignPhase(campaign(), NOW)).toBe("live");
    expect(campaignPhase(campaign({ starts_at: day(1) }), NOW)).toBe("scheduled");
  });
  it("offers a retry only when the hold is over", () => {
    expect(rewardActions({ status: "APPROVED", available_at: day(1) }, NOW)).toEqual(["reject"]);
    expect(rewardActions({ status: "APPROVED", available_at: day(-1) }, NOW)).toEqual(["retry", "reject"]);
    expect(rewardActions({ status: "CREDITED", available_at: null }, NOW)).toEqual(["reverse"]);
  });
});

describe("campaign page", () => {
  it("cancels with a reason, and rejects unpaid rewards unless told to keep them", async () => {
    route.params = { id: "3" };
    handler = (url) => (/campaigns\/3\/(cancel\/)?$/.test(url) ? json(200, { message: "ok", data: campaign() }) : url.includes("/report/") ? json(404, { message: "none" }) : undefined);
    await act(async () => { render(<CampaignPage />); });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel campaign" }));
    const dialog = screen.getByRole("dialog");
    const go = within(dialog).getByRole("button", { name: "Cancel campaign" }) as HTMLButtonElement;
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: "no" } });
    expect(go.disabled).toBe(true); // the server needs 3 characters
    fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: "Fraud" } });
    await act(async () => { fireEvent.click(go); });
    expect(writes()).toEqual([{ url: "/api/staff/growth/campaigns/3/cancel/", method: "POST", body: { reason: "Fraud", keep_pending_rewards: false } }]);
  });

  it("shows why the server refused an approval", async () => {
    route.params = { id: "3" };
    handler = (url, method) => method === "POST"
      ? json(403, { message: "Someone other than the creator must approve this campaign" })
      : /campaigns\/3\/$/.test(url) ? json(200, { message: "ok", data: campaign({ status: "pending_approval" }) }) : undefined;
    await act(async () => { render(<CampaignPage />); });
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve" })); });
    expect(within(screen.getByRole("dialog")).getByText(/Someone other than the creator/)).toBeTruthy();
  });
});

describe("rewards page", () => {
  it("opens on the review queue from a link, and approves a reward", async () => {
    route.query = "view=review";
    handler = (url, method) => method === "POST"
      ? json(200, { message: "ok", data: reward({ status: "APPROVED", settlement_error: "Wallet locked" }) })
      : url.includes("/growth/rewards/") ? json(200, page([reward()])) : undefined;
    await act(async () => { render(<RewardsPage />); });
    expect(calls[0].url).toContain("review_required=true");
    fireEvent.click(await screen.findByText("Airtime Week"));
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve" })); });
    expect(writes()[0].url).toBe("/api/staff/growth/rewards/21/approve/");
    // Approved but not paid: say so instead of reporting success.
    expect(screen.getByText(/crediting failed: Wallet locked/)).toBeTruthy();
  });
});

describe("access", () => {
  it("shows only the tabs the staff member can use, and starts them on the first one", async () => {
    handler = (url) => (/growth\/(campaigns|badges|issues|overview)\//.test(url) || url.includes("/config/") ? json(403, { message: "no" }) : undefined);
    await act(async () => { render(<GrowthLayout><GrowthOverviewPage /></GrowthLayout>); });
    await waitFor(() => expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Rewards", "Referrals", "Customers"]));
    expect(router.replace).toHaveBeenCalledWith("/growth/rewards");
    expect(calls.some((c) => c.url.includes("/growth/overview/"))).toBe(false);
  });
});
