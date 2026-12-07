import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { billChecks, typeColors } from "@/components/bills/BillOverview";
import { Donut } from "@/components/finance/charts";
import { DataTable } from "@/components/ui/kit";
import type { BillAuditRow, BillAuditSummary } from "@/lib/staffApi";

const row = (o: Partial<BillAuditRow>): BillAuditRow => ({
  count: 0, total_spent: 0, customer_paid: 0, customer_fee: 0, provider_commission: 0, revenue: 0, provider_cost: 0, gross_profit: 0,
  cashback_cost: 0, net_profit: 0, commission_rate: 0, cost_rate: 0, net_margin_rate: 0, failure_rate: 0, average_bill: 0, settled_count: 0,
  settled_amount: 0, unsettled_count: 0, unsettled_amount: 0, mismatch_count: 0, pending_count: 0, pending_amount: 0, failed_count: 0,
  failed_amount: 0, unknown_cost_count: 0, ...o,
});
const summary = (totals: Partial<BillAuditRow>, extra: Partial<BillAuditSummary> = {}) =>
  ({ totals: row(totals), by_provider: [], by_biller_type: [], matrix: [], comparison: [], open_exceptions: [], uncategorised_count: 0, period: { from: "", to: "" }, ...extra }) as BillAuditSummary;

describe("bill checks", () => {
  it("turns problems into actions that open the right list", () => {
    const transactions = vi.fn();
    const exceptions = vi.fn();
    const checks = billChecks(
      summary({ mismatch_count: 2, unsettled_count: 5, failure_rate: 7, failed_count: 30, net_profit: -10 }, { open_exceptions: [{ provider: "9psb", type: "amount_mismatch", count: 3 }] }),
      { exceptions, transactions },
    );
    const by = Object.fromEntries(checks.map((c) => [c.key, c]));
    expect(by.exceptions.status).toBe("warn");
    expect(by.mismatch.status).toBe("bad");
    expect(by.loss.status).toBe("bad");
    by.mismatch.onClick!();
    expect(transactions).toHaveBeenCalledWith({ settlement_status: "mismatch" });
    by.failures.onClick!();
    expect(transactions).toHaveBeenCalledWith({ status: "failed" });
    by.exceptions.onClick!();
    expect(exceptions).toHaveBeenCalled();
  });

  it("is all green when bills are clean", () => {
    const checks = billChecks(summary({ net_profit: 100, failure_rate: 1 }), { exceptions: () => {}, transactions: () => {} });
    expect(checks.every((c) => c.status === "ok")).toBe(true);
  });

  it("colours biller types by spend so the donut and table agree", () => {
    const colors = typeColors([row({ category: "DATA", customer_paid: 10 }), row({ category: "ELECTRICITY", customer_paid: 90 })]);
    expect(colors.ELECTRICITY).toBe("#1e3a8a");
    expect(colors.DATA).toBe("#c08a00");
  });
});

describe("Donut", () => {
  it("picks a slice from the legend", () => {
    const onPick = vi.fn();
    render(<Donut items={[{ key: "AIRTIME", label: "Airtime", value: 30 }, { key: "DATA", label: "Data", value: 70 }]} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: /Airtime/ }));
    expect(onPick).toHaveBeenCalledWith("AIRTIME");
    expect(screen.getByRole("button", { name: /Data.*70\.0%/ })).toBeInTheDocument();
  });
});

describe("DataTable sorting", () => {
  it("sorts columns that opt in", () => {
    render(
      <DataTable
        columns={[
          { key: "name", header: "Name", sortValue: (r: { name: string; n: number }) => r.name },
          { key: "n", header: "N", align: "right", sortValue: (r) => r.n },
        ]}
        rows={[{ name: "b", n: 1 }, { name: "a", n: 3 }, { name: "c", n: 2 }]}
        rowKey={(r) => r.name}
      />,
    );
    const names = () => screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent);
    fireEvent.click(screen.getByRole("button", { name: /^N\b/ }));
    expect(names()).toEqual(["a", "c", "b"]);
    fireEvent.click(screen.getByRole("button", { name: /Name/ }));
    expect(names()).toEqual(["a", "b", "c"]);
  });
});
