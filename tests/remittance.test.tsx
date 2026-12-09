import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReportedFee } from "@/components/finance/journal";
import { Remittance } from "@/components/finance/remittance";
import { captureRemittanceDay, getRemittance, type RemittanceDay, type RemittanceReport } from "@/lib/staffApi";
import { clearApiCache } from "@/lib/useApi";

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem("access_token", "staff-token");
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
  clearApiCache();
});

const url = (i = 0) => String(fetchMock.mock.calls[i][0]);
const body = (i = 0) => JSON.parse(String((fetchMock.mock.calls[i][1] as RequestInit).body));

const figures = { count: 120, with_stamp_duty_count: 41, amount: 1850000, customer_paid: 1854450, customer_fee: 2400, provider_fee: 1290, eldorado_fee: 1110, stamp_duty: 2050, remittance_due: 1110, provider_fee_mismatch_count: 0 };

const day = (over: Partial<RemittanceDay> = {}): RemittanceDay => ({
  ...figures,
  date: "2026-12-07",
  by_channel: [{ ...figures, channel: "interbank_transfer" }],
  remittance: { due: 1110, received: 1100.75, fee_credits_count: 119, variance: -9.25, status: "short" },
  settlement_account: {
    number: "1100000001", status: "captured", error: null, opening_balance: 45200, closing_balance: 46300.75,
    credits_count: 119, credits_amount: 1100.75, fee_credits_count: 119, fee_credits_amount: 1100.75, debits_count: 0, debits_amount: 0,
    statement_truncated: false, continuity_gap: 0, captured_at: "2026-12-08T00:10:04+01:00",
  },
  ...over,
});

const report = (days: RemittanceDay[]): RemittanceReport => ({
  period: { from: "2026-12-07", to: "2026-12-08" },
  settlement_account: "1100000001",
  rates: { transfer_fee: 20, provider_fee: 10.75, eldorado_fee: 9.25, stamp_duty: 50, stamp_duty_threshold: 10000 },
  totals: { ...figures, received: 1100.75, variance: -9.25, days_captured: 1, days_short: 1, days_over: 0 },
  opening_balance: 45200,
  closing_balance: 46300.75,
  days,
});

describe("remittance endpoints (§7)", () => {
  it("reads the report and captures a day (yesterday by default)", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, { message: "ok", data: {} }));
    await getRemittance({ from: "2026-12-01", to: "2026-12-07" });
    await captureRemittanceDay("2026-12-07");
    await captureRemittanceDay();
    expect(url(0)).toMatch(/\/staff\/finance-audit\/reports\/remittance\/\?from=2026-12-01&to=2026-12-07$/);
    expect(url(1)).toMatch(/\/staff\/finance-audit\/reports\/remittance\/capture\/$/);
    expect(body(1)).toEqual({ date: "2026-12-07" });
    expect(body(2)).toEqual({});
  });
});

describe("Remittance report", () => {
  it("shows due vs received, flags days that need a look, and days not captured", async () => {
    const notCaptured = day({ date: "2026-12-08", remittance: { due: 500, received: null, fee_credits_count: null, variance: null, status: "not_captured" }, settlement_account: null });
    const flagged = day({ provider_fee_mismatch_count: 2 });
    fetchMock.mockResolvedValue(jsonResponse(200, { message: "ok", data: report([flagged, notCaptured]) }));
    render(<Remittance range={{ from: "2026-12-07", to: "2026-12-08" }} />);
    await screen.findByText("Due from 9PSB");
    expect(screen.getByText(/1 day hasn't been read from 9PSB yet/)).toBeTruthy();
    expect(screen.getByText(/1 day needs a look \(2026-12-07\)/)).toBeTruthy();
    expect(screen.getAllByText("Short").length).toBeGreaterThan(0);
    expect(screen.getByText("Not captured")).toBeTruthy();
  });

  it("captures a day from its detail and shows the result", async () => {
    const before = day({ date: "2026-12-08", remittance: { due: 500, received: null, fee_credits_count: null, variance: null, status: "not_captured" }, settlement_account: null });
    const after = day({ date: "2026-12-08", remittance: { due: 500, received: 500, fee_credits_count: 54, variance: 0, status: "matched" } });
    fetchMock.mockImplementation(async (u: string, init?: RequestInit) =>
      init?.method === "POST"
        ? jsonResponse(200, { message: "Settlement account captured", data: after })
        : jsonResponse(200, { message: "ok", data: report([before]) }),
    );
    render(<Remittance range={{ from: "2026-12-08", to: "2026-12-08" }} />);
    fireEvent.click(await screen.findByText("2026-12-08"));
    fireEvent.click(screen.getByRole("button", { name: /Capture now/ }));
    await waitFor(() => expect(screen.getByText(/2026-12-08: Settlement account captured/)).toBeTruthy());
    const post = fetchMock.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === "POST")!;
    expect(JSON.parse(String((post[1] as RequestInit).body))).toEqual({ date: "2026-12-08" });
  });
});

describe("ReportedFee", () => {
  it("flags 9PSB reporting a charge other than the booked ₦10.75", () => {
    const { container, rerender } = render(<ReportedFee entry={{ reported_provider_fee: 10.75, provider_cost: 10.75, provider_cost_source: "fixed" }} />);
    expect(container.textContent).not.toMatch(/booked/);
    rerender(<ReportedFee entry={{ reported_provider_fee: 15, provider_cost: 10.75, provider_cost_source: "fixed" }} />);
    expect(container.textContent).toMatch(/≠.*10\.75 booked/);
    rerender(<ReportedFee entry={{ reported_provider_fee: null, provider_cost: 10.75, provider_cost_source: "fixed" }} />);
    expect(container.textContent).toBe("Not reported");
  });
});
