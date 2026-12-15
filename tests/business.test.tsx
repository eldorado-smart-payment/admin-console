import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const route = { params: {} as Record<string, string>, search: "" };
vi.mock("next/navigation", () => ({
  useParams: () => route.params,
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(route.search),
  usePathname: () => "/business",
}));

import InvoicePage from "@/app/(main)/business/invoices/[id]/page";
import PaymentLinksPage from "@/app/(main)/business/links/page";
import {
  invoiceBlock, invoiceState, invoiceStateQuery, invoices, linkBlock, linkState, linkStateQuery, paymentLinks, recordActions,
  type Invoice, type PaymentLink,
} from "@/lib/businessApi";
import { clearApiCache } from "@/lib/useApi";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem("access_token", "staff-token");
  clearApiCache();
  route.params = {};
  route.search = "";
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
const page = <T,>(data: T[]) => ({ count: data.length, currentPage: 1, totalPages: 1, nextPage: null, previousPage: null, data });
const callWith = (method: string) => fetchMock.mock.calls.findIndex((c) => (c[1] as RequestInit | undefined)?.method === method);

const owner = { id: 10, email: "ada@example.com", username: "ada", name: "Ada Lovelace", phone_number: "08000000001" };
const link = (over: Partial<PaymentLink> = {}): PaymentLink => ({
  id: 42, payment_link_id: "3f6c", reference_id: "REF42", owner, description: "Red shoes", amount: "1500.00", currency: "NGN",
  payment_method: "Bank_Transfer", link: "https://example.com/pay/3f6c", qr_code_url: null, status: "pending",
  is_active: true, is_completed: false, is_deleted: false, view_count: 3, last_viewed_at: null, created_at: "2026-12-14T19:53:59Z", ...over,
});
const invoice = (over: Partial<Invoice> = {}): Invoice => ({
  id: 7, invoice_id: "INV7", owner, recipient_user_id: null, invoice_type: "SERVICE", currency: "NGN", amount: 5000, email: "buyer@example.com",
  receiver_name: "Bola", receiver_phone_number: null, receiver_address: null, description: "Logo design", items: [{ name: "Logo", qty: 1 }],
  due_date: "2026-12-12", is_overdue: true, pay_link: "https://example.com/inv/7", status: "Pending", is_paid: false, is_rejected: false,
  is_active: true, is_deleted: false, created_at: "2026-12-01T00:00:00Z", updated_at: null, payment: null, ...over,
});

describe("endpoints", () => {
  it("lists and reads metrics under /staff/payment-links/ and /staff/invoices/", async () => {
    await paymentLinks.list({ search: "ada", deleted: "all", is_active: "false", start_date: "2026-12-01", page: 2 });
    await invoices.list({ overdue: "true", invoice_type: "SERVICE", user: "10" });
    await invoices.metrics({ start_date: "2026-12-01", end_date: "2026-12-14", user: "10" });
    expect(url(0)).toMatch(/\/staff\/payment-links\/\?search=ada&deleted=all&is_active=false&start_date=2026-12-01&page=2$/);
    expect(url(1)).toMatch(/\/staff\/invoices\/\?overdue=true&invoice_type=SERVICE&user=10$/);
    expect(url(2)).toMatch(/\/staff\/invoices\/metrics\/\?start_date=2026-12-01&end_date=2026-12-14&user=10$/);
  });

  it("switch off, on and restore are POSTs with the reason", async () => {
    await invoices.act(7, "deactivate", "Sent by mistake");
    await paymentLinks.act(42, "restore", "Deleted in error");
    expect(url(0)).toMatch(/\/staff\/invoices\/7\/deactivate\/$/);
    expect(init(0).method).toBe("POST");
    expect(body(0)).toEqual({ reason: "Sent by mistake" });
    expect(url(1)).toMatch(/\/staff\/payment-links\/42\/restore\/$/);
  });

  it("delete sends the reason in the query and the body (some clients drop DELETE bodies)", async () => {
    await paymentLinks.act(42, "delete", "Reported as fraud");
    expect(init().method).toBe("DELETE");
    expect(url()).toMatch(/\/staff\/payment-links\/42\/\?reason=Reported\+as\+fraud$/);
    expect(body()).toEqual({ reason: "Reported as fraud" });
  });

  it("bulk delete posts ids and reason", async () => {
    await invoices.bulkDelete([7, 8], "Spam");
    expect(url()).toMatch(/\/staff\/invoices\/bulk-delete\/$/);
    expect(body()).toEqual({ ids: [7, 8], reason: "Spam" });
  });
});

describe("helpers", () => {
  it("offers only actions the server will accept", () => {
    expect(recordActions(link(), linkBlock(link()))).toEqual([{ action: "deactivate" }, { action: "delete" }]);
    expect(recordActions(link({ is_active: false, is_completed: true }), linkBlock(link({ is_completed: true })))).toEqual([
      { action: "activate", disabled: "A completed payment link can't be reactivated." },
      { action: "delete" },
    ]);
    expect(recordActions(link({ is_deleted: true }), null)).toEqual([{ action: "restore" }]);
    expect(invoiceBlock(invoice({ is_paid: true }))).toMatch(/paid invoice/);
    expect(invoiceBlock(invoice({ is_rejected: true }))).toMatch(/rejected invoice/);
    expect(invoiceBlock(invoice())).toBeNull();
  });

  it("names states, most important first", () => {
    expect(linkState(link({ is_deleted: true, is_completed: true }))).toBe("deleted");
    expect(linkState(link({ is_completed: true }))).toBe("completed");
    expect(invoiceState(invoice())).toBe("overdue");
    expect(invoiceState(invoice({ is_paid: true }))).toBe("paid");
    expect(invoiceState(invoice({ is_active: false }))).toBe("inactive");
  });

  it("maps the state chips to the contract's filters", () => {
    expect(linkStateQuery("completed")).toEqual({ is_completed: "true" });
    expect(invoiceStateQuery("unpaid")).toEqual({ is_paid: "false", is_rejected: "false" });
    expect(invoiceStateQuery("overdue")).toEqual({ overdue: "true" });
    expect(invoiceStateQuery("")).toEqual({});
  });
});

describe("payment links list", () => {
  it("bulk-deletes the ticked links with a reason and reports skipped ids", async () => {
    fetchMock.mockImplementation(async (_u: unknown, i?: RequestInit) =>
      i?.method === "POST"
        ? json(200, { message: "1 deleted", data: { deleted: 1, deleted_ids: [42], skipped_ids: [43] } })
        : json(200, { message: "ok", data: page([link(), link({ id: 43, description: "Blue hat" }), link({ id: 44, description: "Gone", is_deleted: true })]) }),
    );
    render(<PaymentLinksPage />);
    await screen.findByText("Blue hat");
    expect((screen.getByLabelText("Select 44") as HTMLInputElement).disabled).toBe(true); // already deleted
    fireEvent.click(screen.getByLabelText("Select this page"));
    fireEvent.click(screen.getByRole("button", { name: /Delete 2/ }));
    const dialog = screen.getByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Delete 2" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true); // reason first
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Spam links" } });
    fireEvent.click(confirm);
    await screen.findByText(/1 payment link deleted\. 1 skipped .*#43/);
    expect(body(callWith("POST"))).toEqual({ ids: [42, 43], reason: "Spam links" });
  });

  it("a completed link can't be switched back on from the list", async () => {
    fetchMock.mockImplementation(async () => json(200, { message: "ok", data: page([link({ is_active: false, is_completed: true })]) }));
    render(<PaymentLinksPage />);
    const on = await screen.findByRole("button", { name: "Switch on" });
    expect((on as HTMLButtonElement).disabled).toBe(true);
    expect(on.getAttribute("title")).toMatch(/completed/);
  });
});

describe("invoice page", () => {
  it("shows items and the payment, and shows a refusal from the server", async () => {
    route.params = { id: "7" };
    fetchMock.mockImplementation(async (_u: unknown, i?: RequestInit) =>
      i?.method === "POST"
        ? json(400, { message: "Invoice is already inactive." })
        : json(200, { message: "ok", data: invoice({ payment: { id: 3, transaction_id: "INV-TX", amount: 5000, payer: "buyer@example.com", payment_gateway: null, status: "Pending", is_success: false, is_accepted: false, is_rejected: false, created_at: null } }) }),
    );
    render(<InvoicePage />);
    expect(await screen.findByText("Logo")).toBeTruthy();
    expect(screen.getByText("INV-TX")).toBeTruthy();
    expect(screen.getByText(/Overdue: it was due on 2026-12-12/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Switch off/ }));
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox"), { target: { value: "Customer asked" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Switch off" }));
    await screen.findByText("Invoice is already inactive.");
    await waitFor(() => expect(body(callWith("POST"))).toEqual({ reason: "Customer asked" }));
    expect(url(callWith("POST"))).toMatch(/\/staff\/invoices\/7\/deactivate\/$/);
  });
});
