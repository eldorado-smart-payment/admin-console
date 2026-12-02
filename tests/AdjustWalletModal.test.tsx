import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdjustWalletModal } from "@/components/finance/AdjustWalletModal";

const adjustment = {
  id: 41,
  type: "credit",
  status: "processing",
  user: 1203,
  user_email: "customer@example.com",
  account_number: "1100000001",
  amount: 250,
  transaction_id: "ADJ26120114301299123",
  reason: "Refund for failed airtime",
  update_ledger: true,
  ledger_updated: false,
  provider_response: {},
  confirmation_response: {},
  error: "",
  requested_by: 17,
  requested_by_email: "ada@eldoradosp.com",
  created_at: "2026-12-01T10:00:00+01:00",
  updated_at: "2026-12-01T10:00:00+01:00",
  completed_at: null,
};

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function fillForm() {
  fireEvent.change(screen.getByLabelText("9PSB account number"), { target: { value: "1100000001" } });
  fireEvent.change(screen.getByLabelText("Amount (₦)"), { target: { value: "250" } });
  fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value: "Refund for failed airtime" } });
}

const sentBody = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string);

describe("AdjustWalletModal", () => {
  const fetchMock = vi.fn();
  beforeEach(() => vi.stubGlobal("fetch", fetchMock));
  afterEach(() => {
    cleanup();
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("can't be reviewed until update_ledger is chosen explicitly", () => {
    render(<AdjustWalletModal onClose={() => {}} onDone={() => {}} />);
    fillForm();
    expect(screen.getByRole("button", { name: "Review" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/^Yes — also post/));
    expect(screen.getByRole("button", { name: "Review" })).toBeEnabled();
  });

  it("after a network failure, locks the request and retries with the same idempotency key", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    fetchMock.mockResolvedValueOnce(jsonResponse(202, { message: "Wallet credit processing", data: adjustment }));
    render(<AdjustWalletModal onClose={() => {}} onDone={() => {}} />);
    fillForm();
    fireEvent.click(screen.getByLabelText(/^No — adjust only/));
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /^Credit ₦250\.00$/ })));

    expect(screen.getByText(/We don.t know whether this went through/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Retry (same request)" })));

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [first, second] = fetchMock.mock.calls.map(sentBody);
    expect(second.idempotency_key).toBe(first.idempotency_key);
    expect(first.idempotency_key.length).toBeGreaterThanOrEqual(8);
    expect(first).toMatchObject({ account_number: "1100000001", amount: 250, update_ledger: false });
  });

  it("on 202 tells the user not to resend", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(202, { message: "Wallet credit processing", data: adjustment }));
    const onDone = vi.fn();
    render(<AdjustWalletModal onClose={() => {}} onDone={onDone} />);
    fillForm();
    fireEvent.click(screen.getByLabelText(/^Yes — also post/));
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /^Credit/ })));
    expect(screen.getByText("Do not resend.")).toBeInTheDocument();
    expect(onDone).toHaveBeenCalled();
  });

  it("on 502 shows the failed adjustment from `errors`", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(502, { message: "Insufficient float", errors: { ...adjustment, status: "failed", error: "Insufficient float" } }),
    );
    render(<AdjustWalletModal onClose={() => {}} onDone={() => {}} />);
    fillForm();
    fireEvent.click(screen.getByLabelText(/^Yes — also post/));
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /^Credit/ })));
    expect(screen.getByText(/9PSB rejected the adjustment: Insufficient float/)).toBeInTheDocument();
    expect(screen.getByText("Open adjustment #41")).toBeInTheDocument();
  });

  it("on 400 returns to the editable form with the server's reason", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { message: "Insufficient in-app balance", errors: "Bad request" }));
    render(<AdjustWalletModal onClose={() => {}} onDone={() => {}} />);
    fillForm();
    fireEvent.click(screen.getByLabelText(/^Yes — also post/));
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /^Credit/ })));
    expect(screen.getByText("Insufficient in-app balance")).toBeInTheDocument();
    expect(screen.getByLabelText("Amount (₦)")).toBeEnabled();
  });
});
