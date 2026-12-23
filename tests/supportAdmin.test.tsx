import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const route = { params: {} as Record<string, string> };
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useParams: () => route.params,
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/support",
}));

import CardDetailPage from "@/app/(main)/cards/list/[cardId]/page";
import ContactMessagesPage from "@/app/(main)/support/page";
import EmailTemplatesPage from "@/app/(main)/support/email-templates/page";
import FaqsPage from "@/app/(main)/support/faqs/page";
import { CustomerActivity, CustomerSupportActions } from "@/components/support/CustomerSupport";
import { TransferFixes } from "@/components/support/TransferFixes";
import { contactStatus, faqAnswers, normalisePhone } from "@/lib/supportApi";
import { clearApiCache } from "@/lib/useApi";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const page = <T,>(data: T[]) => ({ message: "ok", data: { data, count: data.length, currentPage: 1, totalPages: 1, nextPage: null, previousPage: null } });
const fetchMock = vi.fn();
type Handler = (url: string, init: RequestInit) => Response | undefined;
let handler: Handler = () => undefined;

beforeEach(() => {
  clearApiCache();
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (u: string, i: RequestInit = {}) => handler(String(u), i) ?? json(200, page([])));
});
afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  push.mockReset();
  vi.unstubAllGlobals();
  handler = () => undefined;
});

/** The first call with this method whose URL matches. */
const call = (method: string, re: RegExp) => {
  const c = fetchMock.mock.calls.find(([u, i]) => re.test(String(u)) && ((i as RequestInit | undefined)?.method ?? "GET") === method);
  if (!c) throw new Error(`no ${method} ${re}`);
  return { url: String(c[0]), body: (c[1] as RequestInit).body ? JSON.parse(String((c[1] as RequestInit).body)) : undefined };
};
const typeReason = (text = "Customer asked by phone") => fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value: text } });

describe("helpers", () => {
  it("works the contact status out in the contract's order", () => {
    expect(contactStatus({ is_pending: true, is_contacted: true, issue_resolved: true })).toBe("resolved");
    expect(contactStatus({ is_pending: true, is_contacted: true, issue_resolved: false })).toBe("contacted");
    expect(contactStatus({ is_pending: true, is_contacted: false, issue_resolved: false })).toBe("pending");
    expect(contactStatus({ is_pending: false, is_contacted: false, issue_resolved: false })).toBe("new");
  });

  it("stores phones as 234…", () => {
    expect(normalisePhone("08012345678")).toBe("2348012345678");
    expect(normalisePhone("+234 801 234 5678")).toBe("2348012345678");
  });

  it("reads FAQ answers given as text or a list", () => {
    expect(faqAnswers("One")).toEqual(["One"]);
    expect(faqAnswers(["A", " ", "B"])).toEqual(["A", "B"]);
  });
});

describe("contact messages", () => {
  const message = { id: 7, name: "Ada", email: "ada@example.com", message: "My transfer is stuck", is_pending: false, is_contacted: false, issue_resolved: false, staff_comments: null, status: "new" };

  it("saves follow-up flags and comments without asking for a reason", async () => {
    handler = (u, i) => (u.includes("/contact-messages/") && i.method === "GET" ? json(200, page([message])) : undefined);
    render(<ContactMessagesPage />);
    fireEvent.click(await screen.findByText("My transfer is stuck"));
    fireEvent.click(screen.getByLabelText(/Contacted/));
    fireEvent.change(screen.getByLabelText(/Staff comments/), { target: { value: "Called her" } });
    expect(screen.queryByLabelText(/^Reason/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(call("PATCH", /\/api\/staff\/contact-messages\/7\/$/).body).toEqual({ is_pending: false, is_contacted: true, issue_resolved: false, staff_comments: "Called her" }));
  });
});

describe("FAQs", () => {
  it("sends paragraphs as a list, and a single answer as text", async () => {
    render(<FaqsPage />);
    fireEvent.click(screen.getByRole("button", { name: /New FAQ/ }));
    fireEvent.change(screen.getByLabelText(/Question/), { target: { value: "How do I fund my wallet?" } });
    fireEvent.change(screen.getByLabelText(/^Answer/), { target: { value: "Transfer to your account number\n\nOr use a card" } });
    fireEvent.click(screen.getByRole("button", { name: "Add FAQ" }));
    await waitFor(() =>
      expect(call("POST", /\/faqs\/$/).body).toEqual({ question: "How do I fund my wallet?", answers: ["Transfer to your account number", "Or use a card"] }),
    );
  });
});

describe("email templates", () => {
  it("previews the HTML in a sandbox with no permissions", async () => {
    handler = (u, i) => (u.includes("/email-templates/") && i.method === "GET" ? json(200, page([{ id: 1, name: "welcome", body: "<h1>Hi</h1><script>alert(1)</script>" }])) : undefined);
    render(<EmailTemplatesPage />);
    fireEvent.click(await screen.findByText("welcome"));
    const frame = screen.getByTitle("Email preview");
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("srcdoc")).toContain("<h1>Hi</h1>");
  });
});

describe("card record actions", () => {
  const card = { card_id: "crd_1", masked_number: "**** 4242", currency: "USD", state: "active", is_frozen: false, blocked_due_to_fraud: false, blocked_for_multiple_failures: false, failure_count: 3, livemode: true, created_at: "2026-12-01T00:00:00Z", user: null, recent_payments: [] };

  it("explains a refused delete when the card still holds money", async () => {
    route.params = { cardId: "crd_1" };
    handler = (u, i) => {
      if (/\/cards\/crd_1\/$/.test(u)) return json(200, { message: "ok", data: card });
      if (u.endsWith("/delete/") && i.method === "POST") return json(409, { message: "The card still holds money.", errors: { available_balance: "500", card_currency: "USD" } });
    };
    render(<CardDetailPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Delete card/ }));
    typeReason("Customer asked to close it");
    fireEvent.click(screen.getAllByRole("button", { name: "Delete card" }).at(-1)!);
    expect(await screen.findByText(/still holds \$5\.00\. Ask the customer to withdraw it/)).toBeTruthy();
    expect(call("POST", /\/cards\/crd_1\/delete\/$/).body).toEqual({ reason: "Customer asked to close it" });
  });

  it("only erases a deleted card once its id is typed", async () => {
    route.params = { cardId: "crd_1" };
    handler = (u) => (/\/cards\/crd_1\/$/.test(u) ? json(200, { message: "ok", data: { ...card, state: "deleted" } }) : undefined);
    render(<CardDetailPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Erase record/ }));
    typeReason();
    const erase = screen.getByRole("button", { name: "Erase for good" });
    expect(erase).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByLabelText(/Type the card id/), { target: { value: "crd_1" } });
    fireEvent.click(erase);
    await waitFor(() => expect(call("POST", /\/wipe\/$/).body).toEqual({ reason: "Customer asked by phone", confirm: "crd_1" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/cards/list"));
  });
});

describe("bank transfer record", () => {
  it("changes the status with a reason and passes on the refund note", async () => {
    handler = (u, i) => {
      if (u.endsWith("/charges/")) return json(200, { message: "ok", data: { status: "processing", charges: [{ charge_type: "STAMP_DUTY", transaction_id: "STD1", amount: 50, narration: "Stamp duty", created_at: null }] } });
      if (u.endsWith("/status/") && i.method === "POST") return json(200, { message: "Status updated", data: { note: "No money moved. Refund the customer." } });
    };
    const onStatus = vi.fn();
    render(<TransferFixes transactionId="TRX1" onStatus={onStatus} />);
    expect(await screen.findByText("STD1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Correct status/ }));
    fireEvent.change(screen.getByLabelText(/New status/), { target: { value: "failed" } });
    typeReason("9PSB confirmed the transfer failed");
    fireEvent.click(screen.getByRole("button", { name: "Change status" }));
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith("failed"));
    expect(call("POST", /\/api\/staff\/disbursements\/TRX1\/status\/$/).body).toEqual({ status: "failed", reason: "9PSB confirmed the transfer failed" });
    expect(await screen.findByText(/Refund the customer/)).toBeTruthy();
  });

  it("shows nothing for a transaction that isn't a bank transfer", async () => {
    handler = (u) => (u.endsWith("/charges/") ? json(404, { message: "Not found" }) : undefined);
    const { container } = render(<TransferFixes transactionId="BILL1" onStatus={vi.fn()} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});

describe("customer support", () => {
  it("sends only the changed profile fields, normalised", async () => {
    render(<CustomerSupportActions userId={42} name="Ada Obi" email="ada@example.com" phone="2348000000000" onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Edit profile/ }));
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "Ada.New@Example.com" } });
    fireEvent.change(screen.getByLabelText(/^Phone/), { target: { value: "08012345678" } });
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(call("PATCH", /\/customers\/42\/profile\/$/).body).toEqual({ email: "ada.new@example.com", phone_number: "2348012345678", reason: "Customer asked by phone" }),
    );
  });

  it("explains why unlocking was refused", async () => {
    handler = (u) => (u.endsWith("/outbound-lock/") ? json(409, { message: "Over the tier balance limit" }) : undefined);
    render(<CustomerSupportActions userId={42} name="Ada" email="" phone="" onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Lock or unlock/ }));
    fireEvent.click(screen.getByLabelText("Unlock"));
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    expect(await screen.findByText("Over the tier balance limit")).toBeTruthy();
    expect(call("POST", /\/outbound-lock\/$/).body).toEqual({ locked: false, reason: "Customer asked by phone" });
  });

  it("signs the customer out everywhere", async () => {
    render(<CustomerActivity userId={42} />);
    fireEvent.click(screen.getByRole("tab", { name: "Sessions" }));
    fireEvent.click(await screen.findByRole("button", { name: /Sign out everywhere/ }));
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(call("POST", /\/customers\/42\/sessions\/revoke\/$/).body).toEqual({ all: true, reason: "Customer asked by phone" }));
  });

  it("highlights risky sign-ins", async () => {
    handler = (u) =>
      u.includes("/logins/")
        ? json(200, page([{ id: 1, status: "SUCCESS", device: "iPhone", country: "Nigeria", is_new_device: true, risk_score: 80 }, { id: 2, status: "SUCCESS", device: "Pixel", risk_score: 5 }]))
        : undefined;
    render(<CustomerActivity userId={42} />);
    expect(await screen.findByText("New device")).toBeTruthy();
    const [risky, normal] = screen.getAllByRole("row").slice(1);
    expect(risky.className).toContain("FFF8E1");
    expect(normal.className).not.toContain("FFF8E1");
  });
});
