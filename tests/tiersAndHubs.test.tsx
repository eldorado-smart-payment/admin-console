import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getEconomicsOrNull } from "@/components/hubs/parts";
import { DowngradeModal, limitText, tierLabel } from "@/components/tiers/CustomerTier";
import { downgradeCustomerTier, getCustomerTier, listLockedAccounts, listTiers, type CustomerTier } from "@/lib/staffApi";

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
});

const url = (i = 0) => String(fetchMock.mock.calls[i][0]);
const init = (i = 0) => fetchMock.mock.calls[i][1] as RequestInit;

const customer: CustomerTier = {
  tier: "tier2",
  limits: {
    single_transfer: "100000", daily_transfer: "200000", max_balance: "500000", single_inflow: "100000",
    single_airtime: "10000", daily_airtime: "100000", single_betting: "10000", daily_betting: "100000",
  },
  requirements: ["Tier 1"],
  next_tier: "tier3",
  next_tier_requirements: ["Address"],
  used_today: { transfers: "0", bills: "0", total: "0", airtime: "0", betting: "0" },
  remaining_today: { transfers: "200000", airtime: "100000", betting: "100000" },
  user: { id: 1203, email: "customer@example.com", name: "Ada Obi" },
  account: null,
};

describe("economics", () => {
  it("calls reports/economics with the provider and dates", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { message: "ok", data: { totals: {} } }));
    await getEconomicsOrNull({ from: "2026-12-01", to: "2026-12-06", provider: "9psb" });
    expect(url()).toMatch(/\/staff\/finance-audit\/reports\/economics\/\?from=2026-12-01&to=2026-12-06&provider=9psb$/);
  });

  it("returns null instead of throwing on 403", async () => {
    fetchMock.mockResolvedValue(jsonResponse(403, { message: "You do not have permission" }));
    await expect(getEconomicsOrNull({ from: "2026-12-01", to: "2026-12-06" })).resolves.toBeNull();
  });
});

describe("account tier endpoints", () => {
  it("use the /staff/tiers/ paths", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, { message: "ok", data: {} }));
    await listTiers();
    await getCustomerTier(1203);
    await listLockedAccounts({ page: 2 });
    await downgradeCustomerTier(1203, { tier: "tier1", reason: "NIN found to be invalid" });
    expect(url(0)).toMatch(/\/staff\/tiers\/$/);
    expect(url(1)).toMatch(/\/staff\/tiers\/users\/1203\/$/);
    expect(url(2)).toMatch(/\/staff\/tiers\/locked-accounts\/\?page=2$/);
    expect(url(3)).toMatch(/\/staff\/tiers\/users\/1203\/downgrade\/$/);
    expect(init(3).method).toBe("POST");
    expect(JSON.parse(String(init(3).body))).toEqual({ tier: "tier1", reason: "NIN found to be invalid" });
  });

  it("labels tiers and unlimited limits", () => {
    expect(tierLabel("tier3")).toBe("Tier 3");
    expect(limitText(null)).toBe("Unlimited");
    expect(limitText("50000")).toBe("₦50,000.00");
  });
});

describe("DowngradeModal", () => {
  it("offers only lower tiers and needs a 10-character reason", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { message: "ok", data: { ...customer, tier: "tier0" } }));
    const onDone = vi.fn();
    render(<DowngradeModal current={customer} onClose={() => {}} onDone={onDone} />);

    const select = screen.getByRole("combobox");
    expect([...select.querySelectorAll("option")].map((o) => o.value)).toEqual(["tier0", "tier1"]);
    fireEvent.change(select, { target: { value: "tier0" } });

    const submit = screen.getByRole("button", { name: "Downgrade to Tier 0" });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "too short" } });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Selfie did not match" } });
    expect(submit).toBeEnabled();

    fireEvent.click(submit);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(JSON.parse(String(init().body))).toEqual({ tier: "tier0", reason: "Selfie did not match" });
  });
});
