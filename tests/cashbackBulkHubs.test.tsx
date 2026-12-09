import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bulkChecks, bulkScheduleText, groupScheduleSummary } from "@/components/hubs/bulk";
import { cashbackChecks } from "@/components/hubs/cashback";
import { orNull403 } from "@/components/hubs/parts";
import {
  getBulkGroup, getBulkRun, getBulkSchedule, getBulkSummary, getCashbackSummary, listBulkGroups, listBulkRuns, listBulkSchedules,
  listCashbackCustomers, listCashbackEntries, type BulkSchedule, type BulkSummary, type CashbackSummary,
} from "@/lib/staffApi";

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem("access_token", "staff-token");
  fetchMock.mockImplementation(async () => jsonResponse(200, { message: "ok", data: {} }));
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const url = (i = 0) => String(fetchMock.mock.calls[i][0]);

describe("Cashback Hub endpoints (§20)", () => {
  it("summary, entries and customers hit /staff/cashback/ with their filters", async () => {
    await getCashbackSummary({ from: "2026-12-01", to: "2026-12-31" });
    await listCashbackEntries({ from: "2026-12-01", entry_type: "earn_reversal", user: 1203, page: 2 });
    await listCashbackCustomers({ has_balance: "true", user_email: "ada" });
    expect(url(0)).toMatch(/\/staff\/cashback\/summary\/\?from=2026-12-01&to=2026-12-31$/);
    expect(url(1)).toMatch(/\/staff\/cashback\/entries\/\?from=2026-12-01&entry_type=earn_reversal&user=1203&page=2$/);
    expect(url(2)).toMatch(/\/staff\/cashback\/customers\/\?has_balance=true&user_email=ada$/);
  });

  it("orNull403 turns a missing permission into null and rethrows other errors", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(403, { message: "Forbidden" }));
    expect(await orNull403(() => getCashbackSummary({}))).toBeNull();
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { message: "Boom" }));
    await expect(orNull403(() => getCashbackSummary({}))).rejects.toBeTruthy();
  });
});

describe("Bulk Transfer Hub endpoints (§21)", () => {
  it("summary, runs, run detail, groups and group detail hit /staff/bulk-transfers/", async () => {
    await getBulkSummary({ from: "2026-12-01", to: "2026-12-31" });
    await listBulkRuns({ status: "partially_completed", trigger: "scheduled", page: 1 });
    await getBulkRun(77);
    await listBulkGroups({ scheduled: "true", search: "Sal" });
    await getBulkGroup(12);
    expect(url(0)).toMatch(/\/staff\/bulk-transfers\/summary\/\?from=2026-12-01&to=2026-12-31$/);
    expect(url(1)).toMatch(/\/staff\/bulk-transfers\/runs\/\?status=partially_completed&trigger=scheduled&page=1$/);
    expect(url(2)).toMatch(/\/staff\/bulk-transfers\/runs\/77\/$/);
    expect(url(3)).toMatch(/\/staff\/bulk-transfers\/groups\/\?scheduled=true&search=Sal$/);
    expect(url(4)).toMatch(/\/staff\/bulk-transfers\/groups\/12\/$/);
  });

  it("schedules list and detail (§21.6, §21.7), and runs of one schedule", async () => {
    await listBulkSchedules({ status: "active", type: "recurring", user_email: "payer", page: 1 });
    await getBulkSchedule(7);
    await listBulkRuns({ schedule: 7 });
    expect(url(0)).toMatch(/\/staff\/bulk-transfers\/schedules\/\?status=active&type=recurring&user_email=payer&page=1$/);
    expect(url(1)).toMatch(/\/staff\/bulk-transfers\/schedules\/7\/$/);
    expect(url(2)).toMatch(/\/staff\/bulk-transfers\/runs\/\?schedule=7$/);
  });
});

const cashback = (over: Partial<CashbackSummary["totals"]> = {}, rates: Record<string, number> = { bill_payment: 2 }): CashbackSummary => ({
  period: { from: "2026-12-01", to: "2026-12-31" },
  totals: { earned: 1000, earned_count: 10, spent: 400, spent_count: 3, refunded: 0, reversed: 0, unrecovered: 0, net_awarded: 1000, customers: 5, ...over },
  by_transaction_type: [],
  outstanding_balance: 5000,
  customers_with_balance: 12,
  rates,
  awarding: ["bill_payment"],
});

describe("cashbackChecks", () => {
  it("passes when nothing was lost and every set rate is live", () => {
    const checks = cashbackChecks(cashback(), () => {});
    expect(checks.find((c) => c.key === "unrecovered")?.status).toBe("ok");
    expect(checks.find((c) => c.key === "idle_rates")?.status).toBe("ok");
    expect(checks.find((c) => c.key === "owed")?.title).toMatch(/5,000/);
  });

  it("flags unrecovered cashback and rates that are set but award nothing, and opens reversals", () => {
    const show = vi.fn();
    const checks = cashbackChecks(cashback({ reversed: 300, unrecovered: 120 }, { bill_payment: 2, card_funding: 1.5, inter_bank_transfer: 0 }), show);
    const unrecovered = checks.find((c) => c.key === "unrecovered")!;
    expect(unrecovered.status).toBe("warn");
    unrecovered.onClick?.();
    expect(show).toHaveBeenCalledWith("earn_reversal");
    const idle = checks.find((c) => c.key === "idle_rates")!;
    expect(idle.status).toBe("warn");
    expect(idle.detail).toMatch(/Card funding 1.5%/);
    expect(idle.detail).not.toMatch(/Interbank/);
  });
});

const bulk = (items: Partial<BulkSummary["items"]> = {}, byStatus: BulkSummary["runs_by_status"] = { completed: 10 }): BulkSummary => ({
  period: { from: "2026-12-01", to: "2026-12-31" },
  runs: { runs: 10, customers: 4, recipients: 100, amount_total: 1e6, fee_total: 2000, vat_total: 0, stamp_duty_total: 500, grand_total: 1002500 },
  runs_by_status: byStatus,
  runs_by_trigger: { manual: 6, scheduled: 4 },
  items: { completed: 100, pending: 0, failed: 0, amount_completed: 1e6, ...items },
  groups: { total: 20, with_active_schedule: 5, owners: 9 },
  schedules: { active: 7, one_time: 2, recurring: 5, due_next_24h: 1 },
});

describe("bulkChecks", () => {
  it("passes when every recipient was paid", () => {
    const checks = bulkChecks(bulk(), () => {});
    expect(checks.find((c) => c.key === "failed_items")?.status).toBe("ok");
    expect(checks.some((c) => c.key === "failed_runs")).toBe(false);
  });

  it("is bad above 5% failed recipients, lists failed runs, and opens the right filter", () => {
    const show = vi.fn();
    const checks = bulkChecks(bulk({ completed: 90, failed: 10 }, { completed: 8, failed: 1, partially_completed: 1 }), show);
    const failed = checks.find((c) => c.key === "failed_items")!;
    expect(failed.status).toBe("bad");
    expect(failed.detail).toMatch(/10\.0%/);
    checks.find((c) => c.key === "failed_runs")!.onClick?.();
    expect(show).toHaveBeenCalledWith("failed");
  });

  it("counts active scheduled payments and opens the schedules list", () => {
    const showSchedules = vi.fn();
    const sched = bulkChecks(bulk(), () => {}, showSchedules).find((c) => c.key === "scheduled")!;
    expect(sched.title).toBe("7 scheduled payments active");
    expect(sched.detail).toMatch(/5 recurring, 2 one-time, 1 due in the next 24 hours, across 5 groups/);
    sched.onClick?.();
    expect(showSchedules).toHaveBeenCalled();
  });

  it("warns (not bad) for a small failure rate", () => {
    expect(bulkChecks(bulk({ completed: 99, failed: 1 }), () => {}).find((c) => c.key === "failed_items")?.status).toBe("warn");
  });
});

describe("scheduled payments (§21.6)", () => {
  const sched = (over: Partial<BulkSchedule> = {}): BulkSchedule => ({
    id: 7, created_at: "2026-11-20T10:00:00+01:00", status: "active", schedule_type: "recurring", frequency: "monthly",
    start_at: "2026-11-25T09:00:00+01:00", end_type: "after_count", end_date: null, max_occurrences: 6, occurrences_run: 2,
    next_run_at: "2027-01-25T09:00:00+01:00", cancelled_at: null, narration: "", user_id: 1203, user_email: "payer@example.com",
    user_name: "Bola Ade", group_id: 12, group_name: "Salaries", recipient_count: 3, amount_total: 270000,
    last_run_id: 90, last_run_status: "failed", last_run_failure_reason: "Insufficient balance", ...over,
  });

  it("describes each schedule", () => {
    expect(bulkScheduleText(sched())).toBe("Monthly, 2 of 6 payments");
    expect(bulkScheduleText(sched({ frequency: "weekly", end_type: "on_date", end_date: "2027-06-30" }))).toBe("Weekly, until 2027-06-30");
    expect(bulkScheduleText(sched({ end_type: "until_cancelled" }))).toBe("Monthly, until cancelled");
    expect(bulkScheduleText(sched({ schedule_type: "one_time", frequency: "", end_type: "" }))).toMatch(/^Once on /);
  });

  it("summarises a group by its active schedules", () => {
    expect(groupScheduleSummary({ active_schedules: 2 })).toEqual({ text: "2 active schedules", on: true });
    expect(groupScheduleSummary({ active_schedules: 1 })).toEqual({ text: "1 active schedule", on: true });
    expect(groupScheduleSummary({ active_schedules: 0 })).toEqual({ text: "No active schedules", on: false });
  });
});
