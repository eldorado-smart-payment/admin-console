import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const route = { params: {} as Record<string, string> };
vi.mock("next/navigation", () => ({
  useParams: () => route.params,
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/cards",
}));

import CardDetailPage from "@/app/(main)/cards/list/[cardId]/page";
import CardPaymentPage from "@/app/(main)/cards/payments/[reference]/page";
import CardWaitlistPage from "@/app/(main)/cards/waitlist/page";
import CardSettingsPage from "@/app/(main)/cards/settings/page";
import { ProductForm } from "@/components/cards/ProductForm";
import { CardActionModal, deleteFailure, forbidden, wipeFailure } from "@/components/cards/parts";
import { ApiError } from "@/lib/api";
import {
  cardActions, changeCard, getWaitlistSummary, issuerError, listWaitlist, createCardProduct, deleteCardProduct, formatCardMoney, fromMinor, getCard, getCardOverview, listCardPayments,
  listCardProducts, listCards, requeryCardPayment, resolveCardPayment, resolveEffect, settingGroup, toMinor, updateCardProduct, updateCardSettings,
  type CardPaymentDetail, type CardProduct,
} from "@/lib/cardsApi";
import { clearApiCache } from "@/lib/useApi";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  clearApiCache();
  fetchMock.mockImplementation(async () => json(200, { message: "ok", data: {} }));
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const url = (i = 0) => String(fetchMock.mock.calls[i][0]);
const init = (i = 0) => fetchMock.mock.calls[i][1] as RequestInit;
const body = (i = 0) => JSON.parse(String(init(i).body));

describe("card endpoints", () => {
  it("reads the overview, cards and a card with the issuer balance under /staff/cards/", async () => {
    await getCardOverview({ livemode: "all" });
    await listCards({ search: "4242", currency: "USD", state: "frozen", livemode: "false", page: 2 });
    await getCard("card_abc", true);
    expect(url(0)).toMatch(/\/staff\/cards\/overview\/\?livemode=all$/);
    expect(url(1)).toMatch(/\/staff\/cards\/\?search=4242&currency=USD&state=frozen&livemode=false&page=2$/);
    expect(url(2)).toMatch(/\/staff\/cards\/card_abc\/\?live=true$/);
  });

  it("status changes post the reason", async () => {
    await changeCard("card_abc", "block", "Chargeback fraud");
    expect(url()).toMatch(/\/staff\/cards\/card_abc\/block\/$/);
    expect(init().method).toBe("POST");
    expect(body()).toEqual({ reason: "Chargeback fraud" });
  });

  it("settings go out as one PATCH of values, null to reset", async () => {
    await updateCardSettings({ CARD_USD_TO_NGN_RATE: "1550", CARD_NGN_WITHDRAWAL_FEE_MODE: null });
    expect(url()).toMatch(/\/staff\/cards\/settings\/$/);
    expect(init().method).toBe("PATCH");
    expect(body()).toEqual({ values: { CARD_USD_TO_NGN_RATE: "1550", CARD_NGN_WITHDRAWAL_FEE_MODE: null } });
  });

  it("products: list (paginated or plain), create, patch, delete", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { message: "ok", data: [{ id: 1 }] }));
    const listed = await listCardProducts({ currency: "USD", is_active: "true" });
    expect(listed.count).toBe(1);
    expect(url(0)).toMatch(/\/staff\/cards\/products\/\?currency=USD&is_active=true$/);
    await createCardProduct({ name: "x", key: "k", currency: "USD", card_limit: 500000, creation_fee: "500", subsequent_creation_fee: "500", initial_topup_amount: "500", issuer: "Bridgecard", type: "virtual", is_active: true });
    expect(init(1).method).toBe("POST");
    await updateCardProduct(3, { is_active: false });
    expect(url(2)).toMatch(/\/staff\/cards\/products\/3\/$/);
    expect(init(2).method).toBe("PATCH");
    expect(body(2)).toEqual({ is_active: false });
    await deleteCardProduct(3);
    expect(init(3).method).toBe("DELETE");
  });

  it("payments: stuck filter, requery and resolve", async () => {
    await listCardPayments({ status: "processing", older_than: "30", kind: "fund" });
    expect(url(0)).toMatch(/\/staff\/cards\/payments\/\?status=processing&older_than=30&kind=fund$/);
    await requeryCardPayment("9f2c");
    expect(url(1)).toMatch(/\/staff\/cards\/payments\/9f2c\/requery\/$/);
    await resolveCardPayment("9f2c", { outcome: "failed", confirm: "9f2c", reason: "Issuer confirmed" });
    expect(url(2)).toMatch(/\/staff\/cards\/payments\/9f2c\/resolve\/$/);
    expect(body(2)).toEqual({ outcome: "failed", confirm: "9f2c", reason: "Issuer confirmed" });
  });
});

describe("helpers", () => {
  const card = { state: "active", is_frozen: false, blocked_due_to_fraud: false, blocked_for_multiple_failures: false };
  it("offers only the status changes that make sense", () => {
    expect(cardActions(card)).toEqual(["freeze", "block"]);
    expect(cardActions({ ...card, state: "frozen", is_frozen: true })).toEqual(["unfreeze", "block"]);
    expect(cardActions({ ...card, is_frozen: true, blocked_due_to_fraud: true })).toEqual(["unblock"]);
    expect(cardActions({ ...card, blocked_for_multiple_failures: true })).toEqual(["unblock"]);
    expect(cardActions({ ...card, state: "deleted" })).toEqual([]);
  });

  it("converts and formats card money", () => {
    expect(toMinor("5000")).toBe(500000);
    expect(toMinor("0.1")).toBe(10);
    expect(toMinor("")).toBeNull();
    expect(fromMinor("100000000")).toBe(1000000);
    expect(formatCardMoney("12.5", "USD")).toBe("$12.50");
    expect(formatCardMoney(null, "USD")).toBe("—");
  });

  it("describes what settling does, per the contract table", () => {
    expect(resolveEffect("fund", "failed")).toMatch(/refunded/);
    expect(resolveEffect("create", "failed")).toMatch(/refunded/);
    expect(resolveEffect("unload", "failed")).toMatch(/No change/);
    expect(resolveEffect("unload", "succeeded")).toMatch(/credited/);
    expect(resolveEffect("create", "succeeded")).toMatch(/created and activated/);
    expect(resolveEffect("fund", "succeeded")).toMatch(/already debited/);
  });

  it("groups settings", () => {
    expect(settingGroup("CARD_USD_TO_NGN_RATE")).toBe("Exchange rate");
    expect(settingGroup("CARD_NGN_LIMITS")).toBe("Limits offered to customers");
    expect(settingGroup("CARD_USD_SUBSEQUENT_CREATION_FEE")).toBe("Creation fees and top-ups");
    expect(settingGroup("CARD_USD_FAILED_TRANSACTION_FEE_VALUE")).toBe("Fee rules");
    expect(settingGroup("CARD_UNFREEZE_FEE_NGN")).toBe("Other");
  });
});

describe("CardActionModal", () => {
  it("needs a reason, and says nothing changed when the issuer refuses", async () => {
    fetchMock.mockResolvedValueOnce(json(502, { message: "Issuer timeout" }));
    const onDone = vi.fn();
    render(<CardActionModal card={{ card_id: "card_abc", masked_number: "**** 4242" }} action="freeze" onClose={() => {}} onDone={onDone} />);
    const button = screen.getByRole("button", { name: "Freeze" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Customer asked" } });
    fireEvent.click(button);
    await screen.findByText(/nothing changed/);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("ProductForm", () => {
  it("a starter fills the product in, and amounts go out in minor units", async () => {
    const onSaved = vi.fn();
    fetchMock.mockResolvedValueOnce(json(201, { message: "Card product created", data: { id: 1 } }));
    render(<ProductForm product={null} existing={[]} onClose={() => {}} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole("button", { name: "USD $10,000" }));
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(body()).toEqual({
      name: "USD Virtual Mastercard", key: "virtual-usd-1000000", currency: "USD", card_limit: 1000000,
      creation_fee: "500", subsequent_creation_fee: "500", initial_topup_amount: "500", minimum_topup_amount: "0",
      topup_fee_percentage: "0.00", withdrawal_fee_percentage: "0.00", transaction_fee_percentage: "0.00", foreign_transaction_fee_percentage: "0.00",
      issuer: "Bridgecard", type: "virtual", is_active: true,
    });
  });

  it("hides starters already made; editing sends only what changed", async () => {
    const product: CardProduct = {
      id: 7, name: "NGN Virtual Card", key: "virtual-ngn-100000000", currency: "NGN", card_limit: 100000000,
      creation_fee: "0", subsequent_creation_fee: "0", initial_topup_amount: "0", issuer: "Bridgecard", type: "virtual", is_active: true,
    };
    const { unmount } = render(<ProductForm product={null} existing={[product]} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByRole("button", { name: "USD $5,000" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "NGN ₦1,000,000" })).toBeNull();
    unmount();

    fetchMock.mockResolvedValueOnce(json(200, { message: "Updated", data: product }));
    render(<ProductForm product={product} existing={[]} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.queryByRole("button", { name: "USD $5,000" })).toBeNull();
    fireEvent.change(screen.getAllByDisplayValue("0")[0], { target: { value: "250" } }); // creation fee
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(init().method).toBe("PATCH");
    expect(body()).toEqual({ creation_fee: "25000" });
  });
});

describe("settle a stuck payment", () => {
  const payment: CardPaymentDetail = {
    reference: "9f2c", kind: "create", status: "processing", user: { id: 42, name: "Ada Obi", email: "ada@example.com", phone_number: null },
    card_id: null, amount: "5.00", card_currency: "USD", fee: "0.00", exchange_rate: "1600", wallet_total: "8000.00", wallet_direction: "debit",
    provider_reference: null, livemode: true, created_at: "2026-12-11T09:00:00Z",
  };

  it("needs the outcome, reason, typed reference, and the card id for a succeeded creation", async () => {
    route.params = { reference: "9f2c" };
    fetchMock.mockImplementation(async (u: unknown, i?: RequestInit) =>
      i?.method === "POST" ? json(200, { message: "Payment settled", data: { ...payment, status: "succeeded" } }) : json(200, { message: "ok", data: payment }),
    );
    render(<CardPaymentPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Settle payment/ }));
    fireEvent.click(screen.getByRole("radio", { name: /It succeeded/ }));
    expect(screen.getByText(/card record is created and activated/)).toBeTruthy();
    const settle = screen.getByRole("button", { name: "Mark succeeded" }) as HTMLButtonElement;
    fireEvent.change(screen.getByPlaceholderText("Issuer confirmed the funding failed"), { target: { value: "Issuer shows the card" } });
    fireEvent.change(screen.getByPlaceholderText("card_…"), { target: { value: "card_new" } });
    expect(settle.disabled).toBe(true); // reference not typed yet
    const inputs = screen.getAllByRole("textbox");
    fireEvent.change(inputs[inputs.length - 1], { target: { value: "9f2c" } });
    expect(settle.disabled).toBe(false);
    fireEvent.click(settle);
    await screen.findByText("Payment settled");
    const post = fetchMock.mock.calls.findIndex((c) => (c[1] as RequestInit | undefined)?.method === "POST");
    expect(body(post)).toEqual({ outcome: "succeeded", confirm: "9f2c", reason: "Issuer shows the card", provider_card_id: "card_new" });
  });

  it("explains a 409: already settled", async () => {
    route.params = { reference: "9f2c" };
    fetchMock.mockImplementation(async (_u: unknown, i?: RequestInit) =>
      i?.method === "POST" ? json(409, { message: "Already settled" }) : json(200, { message: "ok", data: { ...payment, kind: "fund" } }),
    );
    render(<CardPaymentPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Settle payment/ }));
    fireEvent.click(screen.getByRole("radio", { name: /It failed/ }));
    fireEvent.change(screen.getByPlaceholderText("Issuer confirmed the funding failed"), { target: { value: "x" } });
    const inputs = screen.getAllByRole("textbox");
    fireEvent.change(inputs[inputs.length - 1], { target: { value: "9f2c" } });
    fireEvent.click(screen.getByRole("button", { name: "Mark failed" }));
    await screen.findByText(/already settled, so nothing was changed/);
  });
});

describe("pricing settings", () => {
  const settings = [
    { key: "CARD_USD_TO_NGN_RATE", value: "1600", default: "1600", overridden: false, help: "USD-to-NGN rate.", rule: "A number of 0 or more" },
    { key: "CARD_USD_DEPOSIT_FEE_MODE", value: null, default: null, overridden: false, help: null, rule: "fixed or percent" },
    { key: "CARD_USD_DEPOSIT_FEE_VALUE", value: null, default: null, overridden: false, help: null, rule: "A number" },
  ];

  it("reviews only real changes, and shows per-setting errors when nothing is saved", async () => {
    fetchMock.mockImplementation(async (_u: unknown, i?: RequestInit) =>
      i?.method === "PATCH" ? json(400, { message: "Invalid", errors: { CARD_USD_DEPOSIT_FEE_VALUE: ["Must be 100 or less."] } }) : json(200, { message: "ok", data: settings }),
    );
    render(<CardSettingsPage />);
    const rate = await screen.findByLabelText("USD to NGN rate");
    fireEvent.change(rate, { target: { value: "1600" } }); // same as now: not a change
    expect((screen.getByRole("button", { name: /Review/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(rate, { target: { value: "1550" } });
    fireEvent.change(screen.getByLabelText("USD deposit fee mode"), { target: { value: "percent" } });
    fireEvent.change(screen.getByLabelText("USD deposit fee value"), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "Review 3 changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Save 3 changes" }));
    await screen.findByText("Must be 100 or less.");
    const patch = fetchMock.mock.calls.findIndex((c) => (c[1] as RequestInit | undefined)?.method === "PATCH");
    expect(body(patch)).toEqual({ values: { CARD_USD_TO_NGN_RATE: "1550", CARD_USD_DEPOSIT_FEE_MODE: "percent", CARD_USD_DEPOSIT_FEE_VALUE: "150" } });
  });
});

describe("contract update: wait-list, delete refusals, issuer balance, transactions", () => {
  it("wait-list list and summary take the same filters", async () => {
    await listWaitlist({ currency: "both", has_comment: "true", search: "netflix", start_date: "2026-12-01", end_date: "2026-12-23", page: 2 });
    await getWaitlistSummary({ currency: "usd" });
    expect(url(0)).toMatch(/\/staff\/cards\/waitlist\/\?currency=both&has_comment=true&search=netflix&start_date=2026-12-01&end_date=2026-12-23&page=2$/);
    expect(url(1)).toMatch(/\/staff\/cards\/waitlist\/summary\/\?currency=usd$/);
  });

  it("explains delete refusals: money on the card is shown in major units of its currency", () => {
    const money = new ApiError("The card still holds money.", 409, { message: "The card still holds money.", errors: { available_balance: "1250", card_currency: "USD" } });
    expect(deleteFailure(money)).toBe("The card still holds $12.50. Ask the customer to withdraw it in the app, then delete the card.");
    const busy = new ApiError("A card payment is still processing; wait for it to settle", 409, null);
    expect(deleteFailure(busy)).toMatch(/still processing/);
    expect(deleteFailure(new ApiError("This card is already deleted", 409, null))).toBe("This card is already deleted");
    expect(deleteFailure(new ApiError("The card issuer could not be reached; try again", 502, null))).toMatch(/nothing changed/);
    expect(deleteFailure(new ApiError("no", 403, null))).toMatch(/cards\.delete_card/);
    expect(wipeFailure(new ApiError("Delete the card first", 409, null))).toBe("Delete the card first");
    expect(wipeFailure(new ApiError("no", 403, null))).toMatch(/owner or the superadmin/);
  });

  it("forbidden() reads useApi results as well as errors", () => {
    expect(forbidden({ status: 403, error: "Forbidden" })).toBe(true);
    expect(forbidden({ status: 500, error: "Boom" })).toBe(false);
    expect(forbidden("You do not have permission")).toBe(false);
    expect(forbidden(new ApiError("no", 401, null))).toBe(true);
  });

  it("issuerError spots the unreachable-issuer answer", () => {
    expect(issuerError({ error: "The card issuer could not be reached" })).toBe("The card issuer could not be reached");
    expect(issuerError({ balance: 1250 })).toBeNull();
    expect(issuerError(undefined)).toBeNull();
  });

  it("card page: issuer balance in minor units, address, appearance and typed transactions", async () => {
    route.params = { cardId: "card_abc" };
    const card = {
      card_id: "card_abc", alias: null, user: { id: 42, name: "Ada Obi", email: "ada@example.com", phone_number: null }, masked_number: "**** 4242",
      brand: "Mastercard", card_type: "virtual", currency: "USD", limit: 500000, limit_display: "$5,000.00", state: "active", is_frozen: false,
      blocked_due_to_fraud: false, blocked_for_multiple_failures: false, balance: "12.50", livemode: true, created_at: "2026-12-01T10:00:00Z",
      expiry: "12/2029", failure_count: 2, recent_payments: [],
      billing_address: { billing_address1: "12 Admiralty Way", billing_city: "Lekki", state: "Lagos", billing_country: "Nigeria", billing_zip_code: "105102" },
      appearance: { style: "abstract", background: "bg_waves_02", color: "#1A73E8" },
      issuer_balance: { balance: 1250, available_balance: 1000, book_balance: 1250, settled_available_balance: 1000, settled_book_balance: 1250 },
    };
    const txn = {
      bridgecard_transaction_reference: "bc_tx_9a1", client_transaction_reference: null, transaction_type: "DECLINED", amount: "6.99", currency: "USD",
      description: "NETFLIX.COM", merchant_name: "NETFLIX.COM", merchant_city: "Los Gatos", merchant_country: "US", transaction_category: "entertainment",
      decline_reason: "Insufficient funds", is_successful: false, is_settled: false, transaction_date: "2026-12-22T10:02:44Z", created_at: "2026-12-22T10:02:46Z",
    };
    fetchMock.mockImplementation(async (u: string) =>
      String(u).includes("/transactions/")
        ? json(200, { message: "ok", data: { count: 1, currentPage: 1, totalPages: 1, nextPage: null, previousPage: null, data: [txn] } })
        : json(200, { message: "Card retrieved", data: card }),
    );
    render(<CardDetailPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Check balance with issuer/ }));
    await screen.findByText("Balance at the issuer");
    expect(screen.getAllByText("$10.00").length).toBeGreaterThan(0); // available_balance 1000 cents
    expect(screen.getByText("12 Admiralty Way")).toBeTruthy();
    expect(screen.getByText("Lekki, Lagos")).toBeTruthy();
    expect(screen.getByText("#1A73E8")).toBeTruthy();
    expect(screen.getByText(/2 declined transactions in a row/)).toBeTruthy();
    expect(await screen.findByText("Insufficient funds")).toBeTruthy();
    expect(screen.getByText("Los Gatos, US · entertainment")).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
  });

  it("wait-list page: tiles filter by currency, and a 403 shows what permission is needed", async () => {
    const page = { count: 1, currentPage: 1, totalPages: 1, nextPage: null, previousPage: null, data: [
      { id: 14, customer: { id: 921, name: "Ada Obi", email: "ada@example.com", phone_number: null }, currencies: ["USD", "NGN"], wants_usd: true, wants_ngn: true,
        comment: "I want to pay for Netflix.", created_at: "2026-12-23T09:12:40Z", updated_at: "2026-12-23T09:12:40Z" },
    ] };
    const summary = { total: 240, usd: 180, ngn: 110, both: 50, usd_only: 130, ngn_only: 60, with_comment: 95 };
    fetchMock.mockImplementation(async (u: string) => json(200, { message: "ok", data: String(u).includes("/summary/") ? summary : page }));
    const { unmount } = render(<CardWaitlistPage />);
    expect(await screen.findByText("I want to pay for Netflix.")).toBeTruthy();
    expect(screen.getByText("240")).toBeTruthy();
    expect(screen.getByText("130 USD only")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Want both/ }));
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => /waitlist\/\?currency=both/.test(String(c[0])))).toBe(true));
    unmount();

    clearApiCache();
    fetchMock.mockImplementation(async () => json(403, { message: "You do not have permission to perform this action." }));
    render(<CardWaitlistPage />);
    expect(await screen.findByText("cards.view_cardwaitlistentry")).toBeTruthy();
  });
});
