import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest, readableMessage } from "@/lib/api";
import { formatMetric, toQuery } from "@/lib/format";
import { adjustWallet, setPassword } from "@/lib/staffApi";

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("readableMessage", () => {
  it("extracts messages from a Django field-error map", () => {
    const raw = "{'email': [ErrorDetail(string='Admin user with this email already exists.', code='unique')], 'phone_number': [ErrorDetail(string=\"Phone isn't valid.\", code='invalid')]}";
    expect(readableMessage(raw)).toBe("email: Admin user with this email already exists.; phone number: Phone isn't valid.");
  });

  it("drops the field name for non_field_errors", () => {
    expect(readableMessage("{'non_field_errors': [ErrorDetail(string='Passwords do not match', code='invalid')]}")).toBe(
      "Passwords do not match",
    );
  });

  it("leaves ordinary messages alone", () => {
    expect(readableMessage("Date range is limited to 366 days")).toBe("Date range is limited to 366 days");
  });
});

describe("format helpers", () => {
  it("toQuery drops empty values", () => {
    expect(toQuery({ a: "1", b: "", c: undefined, d: null, e: 0 })).toBe("?a=1&e=0");
    expect(toQuery({ a: "" })).toBe("");
  });

  it("formatMetric treats *_count keys as counts and the rest as money", () => {
    expect(formatMetric("unsettled_count", 1400)).toBe("1,400");
    expect(formatMetric("net_profit", 77000)).toBe("₦77,000.00");
    expect(formatMetric("net_profit", "77000.50")).toBe("₦77,000.50");
    expect(formatMetric("category", "AIRTIME")).toBe("AIRTIME");
  });
});

describe("api client", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("set-password sends no Authorization header even when signed in", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { message: "Password set. You can now sign in." }));
    await setPassword({ uid: "MTc", token: "t", password: "p", confirm_password: "p" });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBeUndefined();
  });

  it("calls the console's own server, with no token", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { message: "ok", data: {} }));
    await apiRequest("/roles/", { method: "GET" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/staff/roles/");
    expect(init.headers.Authorization).toBeUndefined();
  });

  it("throws ApiError carrying status and body", async () => {
    fetchMock.mockResolvedValue(jsonResponse(403, { message: "You can't grant permissions you don't have: x.y" }));
    const err = await apiRequest("/roles/", { method: "POST", body: {} }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(403);
    expect(err.message).toBe("You can't grant permissions you don't have: x.y");
  });

  it("tolerates an empty response body", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 200 }));
    await expect(apiRequest("/roles/3/", { method: "DELETE" })).resolves.toEqual({ status: 200, body: null });
  });

  it("adjustWallet reports the HTTP status so 201 and 202 can be told apart", async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, { message: "Wallet credit processing", data: { id: 41, status: "processing" } }));
    const res = await adjustWallet("credit", {
      account_number: "1100000001",
      amount: 250,
      reason: "Refund for failed airtime",
      update_ledger: true,
      idempotency_key: "key-12345678",
    });
    expect(res.status).toBe(202);
    expect(res.adjustment.status).toBe("processing");
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/staff\/finance-audit\/wallet-adjustments\/credit\/$/);
  });
});
