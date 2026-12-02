import { afterEach, describe, expect, it, vi } from "vitest";
import { displayValue, isUnchanged, kindFromFormat, kindOf, toPayload, validate, valueToText } from "@/lib/config";
import { formatMetric } from "@/lib/format";
import {
  getBillAuditSummary, listProviders, pullBillSettlements, resetConfigSetting, resolveBillAuditException, updateConfigSetting,
} from "@/lib/staffApi";

// The exact help strings the backend sends as `format`.
const FORMATS = {
  decimal: "A number of 0 or more, e.g. 3.7",
  decimal_list: "Comma-separated numbers of 0 or more, e.g. 500000,1000000",
  int: "A whole number of 0 or more",
  int_or_unlimited: "A whole number of 0 or more, or 'unlimited'",
  url: "An https:// URL",
  email: "An email address",
  text: "Text, up to 500 characters",
  timeout: "Seconds, from 1 to 120",
  phone: "A phone number in international format, e.g. +2348012345678",
  country_code: "1 to 3 digits, e.g. 234",
  provider_chain: "Provider names in order, comma-separated, e.g. twilio,termii,ebulksms",
  sender_email: "An email address on one of our domains, verified in AWS SES",
  aws_region: "An AWS region, e.g. eu-north-1",
  callback_url: "An https:// URL on one of our own hosts",
  provider_url: "An https:// URL on the provider's own domain",
  read_only: "Set in the server environment; not editable here",
};

describe("config input rules", () => {
  it("maps every backend format to its input kind", () => {
    for (const [kind, format] of Object.entries(FORMATS)) expect(kindFromFormat(format)).toBe(kind);
  });

  it("falls back on keywords when the help text is reworded, and honours editable: false", () => {
    expect(kindFromFormat("Timeout in seconds (1-120)")).toBe("timeout");
    expect(kindFromFormat("WhatsApp phone number")).toBe("phone");
    expect(kindOf({ format: FORMATS.decimal, editable: false })).toBe("read_only");
  });

  it("validates the messaging, URL and region formats like the server", () => {
    expect(validate("timeout", "30")).toBeNull();
    expect(validate("timeout", "0")).not.toBeNull();
    expect(validate("timeout", "121")).not.toBeNull();
    expect(validate("phone", "whatsapp:+2348012345678")).toBeNull();
    expect(validate("phone", "08012345678")).not.toBeNull();
    expect(validate("country_code", "+234")).toBeNull();
    expect(validate("country_code", "2345")).not.toBeNull();
    expect(validate("provider_chain", "twilio, termii")).toBeNull();
    expect(validate("provider_chain", "twilio,twilio")).toBe("Use each provider at most once");
    expect(validate("provider_chain", "twilio,acme")).toMatch(/Unknown provider: acme/);
    expect(validate("aws_region", "eu-north-1")).toBeNull();
    expect(validate("aws_region", "Europe")).not.toBeNull();
    expect(validate("provider_url", "https://qa.interswitchng.com/passport", "INTERSWITCH_AUTH_URL")).toBeNull();
    expect(validate("provider_url", "https://evil.example.com", "INTERSWITCH_AUTH_URL")).toMatch(/provider's domain/);
    expect(validate("provider_url", "https://evilinterswitchng.com", "INTERSWITCH_AUTH_URL")).not.toBeNull();
    expect(validate("callback_url", "http://eldorado.ng/cb")).toBe("The URL must start with https://");
    expect(validate("read_only", "x")).not.toBeNull();
    expect(validate("text", "  ")).toMatch(/A value is required/);
  });

  it("normalises messaging values the way the server stores them", () => {
    expect(toPayload("provider_chain", "Twilio, termii")).toBe("twilio,termii");
    expect(toPayload("phone", "whatsapp:+234 801 234 5678")).toBe("+2348012345678");
    expect(toPayload("country_code", "+234")).toBe("234");
    expect(toPayload("provider_url", "https://termii.com/api/")).toBe("https://termii.com/api");
    expect(isUnchanged("provider_chain", "twilio, termii", "twilio,termii")).toBe(true);
  });

  it("formats bill audit rates as percentages", () => {
    expect(formatMetric("net_margin_rate", 1.32)).toBe("1.32%");
    expect(formatMetric("net_margin_rate", null)).toBe("—");
    expect(formatMetric("failed_count", 14)).toBe("14");
  });

  it("validates like the server", () => {
    expect(validate("decimal", "4.5")).toBeNull();
    expect(validate("decimal", "-1")).not.toBeNull();
    expect(validate("decimal_list", "500000, 1000000")).toBeNull();
    expect(validate("decimal_list", "500000,,1")).not.toBeNull();
    expect(validate("int", "3")).toBeNull();
    expect(validate("int", "3.5")).not.toBeNull();
    expect(validate("int_or_unlimited", "Unlimited")).toBeNull();
    expect(validate("url", "https://eldorado.ng/logo.png")).toBeNull();
    expect(validate("url", "http://eldorado.ng")).toBe("The URL must start with https://");
    expect(validate("email", "support@eldoradosp.com")).toBeNull();
    expect(validate("email", "support@")).not.toBeNull();
    expect(validate("text", "x".repeat(501))).toBe("Too long: 501/500 characters");
  });

  it("builds the PATCH value and detects no-op edits", () => {
    expect(toPayload("decimal_list", "500000, 1000000")).toEqual([500000, 1000000]);
    expect(toPayload("int_or_unlimited", "UNLIMITED")).toBe("unlimited");
    expect(toPayload("decimal", " 4.5 ")).toBe("4.5");
    expect(isUnchanged("decimal", "4.50", "4.5")).toBe(true);
    expect(isUnchanged("decimal_list", "500000,1000000", [500000, 1000000])).toBe(true);
    expect(isUnchanged("int", "6", 5)).toBe(false);
  });

  it("formats values for editing and display", () => {
    expect(valueToText([500000, 1000000])).toBe("500000,1000000");
    expect(displayValue([500000, 1000000])).toBe("500000, 1000000");
    expect(displayValue("")).toBe("—");
  });
});

describe("config endpoints", () => {
  const fetchMock = vi.fn();
  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("PATCHes the value and POSTs reset under /staff/config/", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ message: "ok", data: {} }), { status: 200 }));
    await updateConfigSetting("CARD_NGN_LIMITS", [500000, 1000000]);
    await resetConfigSetting("CHARGING_FEE");
    const [patch, reset] = fetchMock.mock.calls;
    expect(patch[0]).toMatch(/\/staff\/config\/CARD_NGN_LIMITS\/$/);
    expect(patch[1].method).toBe("PATCH");
    expect(JSON.parse(patch[1].body)).toEqual({ value: [500000, 1000000] });
    expect(reset[0]).toMatch(/\/staff\/config\/CHARGING_FEE\/reset\/$/);
    expect(reset[1].method).toBe("POST");
  });

  it("calls the bill audit endpoints under finance-audit/bills/", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ message: "ok", data: {} }), { status: 200 }));
    await getBillAuditSummary({ from: "2026-12-01", to: "2026-12-31", provider: "9psb", biller_type: "", biller: "" });
    await pullBillSettlements({ providers: ["flutterwave"] });
    await resolveBillAuditException(7, { status: "ignored", resolution_note: "Duplicate line" });
    const [summary, pull, resolve] = fetchMock.mock.calls;
    expect(summary[0]).toMatch(/\/staff\/finance-audit\/bills\/summary\/\?from=2026-12-01&to=2026-12-31&provider=9psb$/);
    expect(pull[0]).toMatch(/\/finance-audit\/bills\/pull\/$/);
    expect(JSON.parse(pull[1].body)).toEqual({ providers: ["flutterwave"] });
    expect(resolve[0]).toMatch(/\/finance-audit\/bills\/exceptions\/7\/resolve\/$/);
  });

  it("asks providers for fresh balances only when refreshing", async () => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ message: "ok", data: {} }), { status: 200 }));
    await listProviders({ category: "Messaging" });
    await listProviders({ refresh: true });
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/staff\/providers\/\?category=Messaging$/);
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/staff\/providers\/\?refresh=true$/);
  });
});
