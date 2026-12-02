/**
 * Input rules for dashboard-editable settings (§15). The server sends each
 * setting's `format` as help text; these mirror the server's checks
 * (config/staff_editable.py) so the editor can pick the right input and catch
 * mistakes early. The server is still the authority: its 400 message is shown
 * if it disagrees (for example a sender or callback domain it doesn't accept).
 */
import type { ConfigSetting, ConfigValue } from "@/lib/staffApi";

export type ConfigKind =
  | "decimal"
  | "decimal_list"
  | "int"
  | "int_or_unlimited"
  | "url"
  | "email"
  | "text"
  | "timeout"
  | "phone"
  | "country_code"
  | "provider_chain"
  | "sender_email"
  | "aws_region"
  | "callback_url"
  | "provider_url"
  | "read_only";

/** The exact help text the server sends for each rule. */
const FORMAT_KIND: Record<string, ConfigKind> = {
  "A number of 0 or more, e.g. 3.7": "decimal",
  "Comma-separated numbers of 0 or more, e.g. 500000,1000000": "decimal_list",
  "A whole number of 0 or more": "int",
  "A whole number of 0 or more, or 'unlimited'": "int_or_unlimited",
  "An https:// URL": "url",
  "An email address": "email",
  "Text, up to 500 characters": "text",
  "Seconds, from 1 to 120": "timeout",
  "A phone number in international format, e.g. +2348012345678": "phone",
  "1 to 3 digits, e.g. 234": "country_code",
  "Provider names in order, comma-separated, e.g. twilio,termii,ebulksms": "provider_chain",
  "An email address on one of our domains, verified in AWS SES": "sender_email",
  "An AWS region, e.g. eu-north-1": "aws_region",
  "An https:// URL on one of our own hosts": "callback_url",
  "An https:// URL on the provider's own domain": "provider_url",
  "Set in the server environment; not editable here": "read_only",
};

/** Fallback for reworded help text: most specific phrases first. */
const FORMAT_HINTS: [RegExp, ConfigKind][] = [
  [/not editable|read.only/, "read_only"],
  [/provider names|provider order/, "provider_chain"],
  [/provider's own domain|provider's domain/, "provider_url"],
  [/our own hosts|callback/, "callback_url"],
  [/our domains|ses/, "sender_email"],
  [/aws region/, "aws_region"],
  [/phone/, "phone"],
  [/seconds|timeout/, "timeout"],
  [/digits|country code/, "country_code"],
  [/comma-separated numbers|number list/, "decimal_list"],
  [/unlimited/, "int_or_unlimited"],
  [/whole number/, "int"],
  [/number/, "decimal"],
  [/url/, "url"],
  [/email/, "email"],
];

export function kindFromFormat(format: string): ConfigKind {
  const exact = FORMAT_KIND[format.trim()];
  if (exact) return exact;
  const f = format.toLowerCase();
  return FORMAT_HINTS.find(([re]) => re.test(f))?.[1] ?? "text";
}

/** The kind for a setting, treating `editable: false` as read-only whatever its format says. */
export function kindOf(setting: Pick<ConfigSetting, "format" | "editable">): ConfigKind {
  return setting.editable === false ? "read_only" : kindFromFormat(setting.format);
}

/** Provider URLs must stay on the provider's own domain (§15). */
export const PROVIDER_DOMAINS: Record<string, string[]> = {
  INTERSWITCH_AUTH_URL: ["interswitchng.com", "interswitch.com", "isw.la"],
  INTERSWITCH_CARD_BASE_URL: ["interswitchng.com", "interswitch.com", "isw.la"],
  INTERSWITCH_BILL_BASE_URL: ["interswitchng.com", "interswitch.com", "isw.la"],
  TERMII_BASE_URL: ["termii.com"],
  EBULKSMS_BASEURL: ["ebulksms.com"],
  EBULKSMS_WHATSAPP_URL: ["ebulksms.com"],
};

/** Messaging providers the server knows today; the server has the final say. */
export const MESSAGING_PROVIDERS = ["ebulksms", "termii", "twilio"];

/** The current value as the text an admin edits. */
export function valueToText(value: ConfigValue): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(",");
  return String(value);
}

/** The current value for display. */
export function displayValue(value: ConfigValue): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

const DECIMAL = /^\d+(\.\d+)?$/;
const INT = /^\d+$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function httpsHost(text: string): { host: string } | { error: string } {
  try {
    const u = new URL(text);
    if (u.protocol !== "https:") return { error: "The URL must start with https://" };
    if (!u.hostname) return { error: "Enter a full https:// URL" };
    return { host: u.hostname.toLowerCase() };
  } catch {
    return { error: "Enter a full https:// URL" };
  }
}

const onDomain = (host: string, domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`));

const splitList = (text: string) => text.split(",").map((p) => p.trim());

/**
 * Returns an error message, or null when the text is acceptable for this kind.
 * `key` is needed only for provider URLs, whose allowed domain depends on the setting.
 */
export function validate(kind: ConfigKind, raw: string, key?: string): string | null {
  const text = raw.trim();
  if (kind === "read_only") return "This setting is set in the server environment and can't be changed here";
  if (!text) return "A value is required. Use Reset to go back to the default.";
  if (text.length > 500) return `Too long: ${text.length}/500 characters`;
  switch (kind) {
    case "decimal":
      return DECIMAL.test(text) ? null : "Enter a number of 0 or more, e.g. 3.7";
    case "decimal_list":
      return splitList(text).every((p) => DECIMAL.test(p))
        ? null
        : "Enter numbers of 0 or more, separated by commas, e.g. 500000,1000000";
    case "int":
      return INT.test(text) ? null : "Enter a whole number of 0 or more";
    case "int_or_unlimited":
      return INT.test(text) || text.toLowerCase() === "unlimited" ? null : "Enter a whole number of 0 or more, or unlimited";
    case "timeout":
      return INT.test(text) && Number(text) >= 1 && Number(text) <= 120 ? null : "Enter a number of seconds from 1 to 120";
    case "phone":
      return /^\+[1-9]\d{7,14}$/.test(text.replace(/^whatsapp:/, "").replace(/ /g, ""))
        ? null
        : "Enter the number in international format, e.g. +2348012345678";
    case "country_code":
      return /^[1-9]\d{0,2}$/.test(text.replace(/^\+/, "")) ? null : "Enter 1 to 3 digits, e.g. 234";
    case "provider_chain": {
      const names = splitList(text.toLowerCase()).filter(Boolean);
      if (names.length === 0) return "Enter at least one provider";
      if (new Set(names).size !== names.length) return "Use each provider at most once";
      const unknown = names.filter((n) => !MESSAGING_PROVIDERS.includes(n));
      return unknown.length ? `Unknown provider: ${unknown.join(", ")}. Use ${MESSAGING_PROVIDERS.join(", ")}` : null;
    }
    case "aws_region":
      return /^[a-z]{2}(-gov)?-[a-z]+-\d$/.test(text) ? null : "Enter an AWS region, e.g. eu-north-1";
    case "email":
    case "sender_email":
      return EMAIL.test(text) ? null : "Enter a valid email address";
    case "url":
    case "callback_url": {
      const r = httpsHost(text);
      return "error" in r ? r.error : null;
    }
    case "provider_url": {
      const r = httpsHost(text);
      if ("error" in r) return r.error;
      const domains = key ? PROVIDER_DOMAINS[key] : undefined;
      return domains && !onDomain(r.host, domains) ? `Must be on the provider's domain: ${domains.join(", ")}` : null;
    }
    case "text":
      return null;
  }
}

/** The value to PATCH, in the form the server stores. */
export function toPayload(kind: ConfigKind, raw: string): ConfigValue {
  const text = raw.trim();
  switch (kind) {
    case "decimal_list":
      return splitList(text).map(Number);
    case "int_or_unlimited":
      return text.toLowerCase() === "unlimited" ? "unlimited" : text;
    case "provider_chain":
      return splitList(text.toLowerCase()).filter(Boolean).join(",");
    case "phone":
      return text.replace(/^whatsapp:/, "").replace(/ /g, "");
    case "country_code":
      return text.replace(/^\+/, "");
    case "provider_url":
      return text.replace(/\/+$/, "");
    default:
      return text;
  }
}

/** True when the edited text means the same as the current value. */
export function isUnchanged(kind: ConfigKind, raw: string, current: ConfigValue): boolean {
  const norm = (t: string) => {
    switch (kind) {
      case "decimal_list":
        return splitList(t).map(Number).join(",");
      case "decimal":
      case "int":
      case "timeout":
        return String(Number(t.trim()));
      default:
        return valueToText(toPayload(kind, t)).toLowerCase();
    }
  };
  return norm(raw) === norm(valueToText(current));
}

/** One-line help shown under the input, beyond the server's `format` text. */
export function extraHint(kind: ConfigKind, key: string): string | null {
  switch (kind) {
    case "provider_chain":
      return `Known providers: ${MESSAGING_PROVIDERS.join(", ")}. The first is tried first.`;
    case "provider_url":
      return PROVIDER_DOMAINS[key] ? `Allowed domains: ${PROVIDER_DOMAINS[key].join(", ")}` : null;
    case "callback_url":
      return "Must be one of our hosts (from ALLOWED_HOSTS or our email domains).";
    case "sender_email":
      return "Must be on one of our email domains and verified in AWS SES.";
    case "phone":
      return "A whatsapp: prefix is accepted and removed.";
    default:
      return null;
  }
}
