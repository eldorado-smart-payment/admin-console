import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BreakdownTable } from "@/components/finance/Report";
import { compactMoney } from "@/components/finance/charts";
import { auditChecks, bridgeSteps } from "@/components/finance/overview";
import { change, eachDay, matchPreset, presetRange, previousRange, rangeLabel } from "@/lib/period";
import type { FloatPosition } from "@/lib/staffApi";

const today = new Date(2026, 11, 7); // 7 Dec 2026

describe("periods", () => {
  it("builds presets from today", () => {
    expect(presetRange("mtd", today)).toEqual({ from: "2026-12-01", to: "2026-12-07" });
    expect(presetRange("7d", today)).toEqual({ from: "2026-12-01", to: "2026-12-07" });
    expect(presetRange("last_month", today)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(presetRange("qtd", today)).toEqual({ from: "2026-10-01", to: "2026-12-07" });
    expect(presetRange("ytd", today)).toEqual({ from: "2026-01-01", to: "2026-12-07" });
    expect(matchPreset({ from: "2026-11-01", to: "2026-11-30" }, today)).toBe("last_month");
  });

  it("compares month to date with the same days last month", () => {
    expect(previousRange({ from: "2026-12-01", to: "2026-12-07" })).toEqual({ from: "2026-11-01", to: "2026-11-07" });
    // 31 March compares with the end of February, not 3 March.
    expect(previousRange({ from: "2026-03-01", to: "2026-03-31" })).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(previousRange({ from: "2026-01-01", to: "2026-01-15" })).toEqual({ from: "2025-12-01", to: "2025-12-15" });
  });

  it("compares any other range with the same number of days just before it", () => {
    expect(previousRange({ from: "2026-12-03", to: "2026-12-07" })).toEqual({ from: "2026-11-28", to: "2026-12-02" });
  });

  it("lists days, labels ranges and computes change", () => {
    expect(eachDay({ from: "2026-11-29", to: "2026-12-02" })).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(rangeLabel({ from: "2026-12-01", to: "2026-12-07" }, today)).toBe("1–7 Dec");
    expect(change(120, 100)).toBeCloseTo(20);
    expect(change(5, 0)).toBeNull();
    expect(compactMoney(1_250_000)).toBe("₦1.3M");
    expect(compactMoney(-42_000)).toBe("-₦42K");
  });
});

const totals = {
  customer_fee: 91000, provider_commission: 41000, revenue: 132000, provider_cost: 52000, gross_profit: 80000,
  cashback_cost: 3000, agent_commission: 0, net_profit: 77000,
  unsettled_count: 14, unsettled_amount: 1200000, unknown_cost_count: 0, pending_count: 0, reversed_count: 9, reversed_amount: 54000,
};

describe("audit overview", () => {
  it("the profit bridge adds up and skips zero costs", () => {
    const steps = bridgeSteps(totals);
    expect(steps.map((s) => s.label)).toEqual(["Customer fees", "Provider commission", "Revenue", "Provider cost", "Gross profit", "Cashback", "Net profit"]);
    expect(91000 + 41000 - 52000 - 3000).toBe(steps[steps.length - 1].value);
  });

  it("flags a float shortfall, open exceptions and unsettled items", () => {
    const float = { variance: -500, provider_total: 100, customer_liability: { total: 600 } } as unknown as FloatPosition;
    const checks = auditChecks(totals, float, 3);
    const byKey = Object.fromEntries(checks.map((c) => [c.key, c.status]));
    expect(byKey).toMatchObject({ float: "bad", exceptions: "warn", unsettled: "warn", unknown_cost: "ok", reversed: "info" });
    expect(checks.find((c) => c.key === "exceptions")?.href).toBe("/finance/exceptions");
  });

  it("passes when everything is clean", () => {
    const clean = { ...totals, unsettled_count: 0, reversed_count: 0 };
    const float = { variance: 10, provider_total: 110, customer_liability: { total: 100 } } as unknown as FloatPosition;
    expect(auditChecks(clean, float, 0).every((c) => c.status === "ok")).toBe(true);
  });
});

describe("BreakdownTable", () => {
  it("sorts by a column when its header is clicked", () => {
    render(
      <BreakdownTable
        rows={[
          { provider: "9psb", net_profit: 100, revenue: 300 },
          { provider: "flutterwave", net_profit: 900, revenue: 1000 },
          { provider: "interswitch", net_profit: -50, revenue: 20 },
        ]}
      />,
    );
    const firstCells = () => screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent);
    expect(firstCells()).toEqual(["9psb", "flutterwave", "interswitch"]);
    fireEvent.click(screen.getByRole("button", { name: /net profit/i }));
    expect(firstCells()).toEqual(["flutterwave", "9psb", "interswitch"]);
    fireEvent.click(screen.getByRole("button", { name: /net profit/i }));
    expect(firstCells()).toEqual(["interswitch", "9psb", "flutterwave"]);
  });
});
