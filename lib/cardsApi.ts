/**
 * Virtual cards, staff side (virtual_card_staff_api_contract.md): cards, cardholders,
 * card products, card pricing settings, card payments and the card wait-list, all under /staff/cards/.
 */
import { apiClient, downloadExport } from "@/lib/api";
import { toQuery } from "@/lib/format";
import type { Envelope, Paginated } from "@/lib/staffApi";

type Query = Record<string, string | number | boolean | undefined | null>;

// ─── Objects ────────────────────────────────────────────────────────────────

export const CARD_CURRENCIES = ["USD", "NGN"] as const;
export type CardCurrency = (typeof CARD_CURRENCIES)[number];

export const CARD_STATES = ["active", "frozen", "blocked", "deleted", "inactive"] as const;
export type CardState = (typeof CARD_STATES)[number];

/** `?livemode=`: "" uses the mode this server issues in (USE_LIVE_CARD). */
export const LIVEMODES = [
  { value: "true", label: "Live" },
  { value: "false", label: "Test" },
  { value: "all", label: "Live and test" },
];

export type CardUser = { id: number; name: string | null; email: string | null; phone_number: string | null };

export type Card = {
  card_id: string;
  alias: string | null;
  user: CardUser | null;
  masked_number: string | null;
  brand: string | null;
  card_type: string | null;
  currency: string;
  /** Minor units: 500000 = $5,000.00. */
  limit: number | null;
  limit_display: string | null;
  state: string;
  is_frozen: boolean;
  blocked_due_to_fraud: boolean;
  blocked_for_multiple_failures: boolean;
  balance: string | null;
  livemode: boolean;
  created_at: string;
};

export type CardDetail = Card & {
  expiry?: string | null;
  cardholder?: { cardholder_id: string; kyc_status: string | null; is_active: boolean } | null;
  fraud_reason?: string | null;
  failure_count?: number | null;
  delete_reason?: string | null;
  billing_address?: BillingAddress | null;
  appearance?: CardAppearance | null;
  available_balance?: string | null;
  book_balance?: string | null;
  updated_at?: string | null;
  recent_payments?: CardPayment[];
  /** Only with ?live=true: the issuer's raw figures in minor units, or why it couldn't be read. */
  issuer_balance?: IssuerBalance | { error: string } | null;
};

export type BillingAddress = {
  billing_address1?: string | null;
  billing_city?: string | null;
  state?: string | null;
  billing_country?: string | null;
  billing_zip_code?: string | null;
  [key: string]: unknown;
};
export type CardAppearance = { style?: string | null; background?: string | null; color?: string | null; [key: string]: unknown };

/** Minor units (1250 = $12.50). */
export type IssuerBalance = {
  balance?: number | null;
  available_balance?: number | null;
  book_balance?: number | null;
  settled_available_balance?: number | null;
  settled_book_balance?: number | null;
};
export const ISSUER_BALANCE_FIELDS: { key: keyof IssuerBalance; label: string }[] = [
  { key: "balance", label: "Balance" },
  { key: "available_balance", label: "Available" },
  { key: "book_balance", label: "Book balance" },
  { key: "settled_available_balance", label: "Settled available" },
  { key: "settled_book_balance", label: "Settled book balance" },
];

export function issuerError(v: CardDetail["issuer_balance"]): string | null {
  return v && typeof v === "object" && "error" in v ? String(v.error || "The card issuer could not be reached") : null;
}

export const CARD_TXN_TYPES = ["DEBIT", "CREDIT", "FEE", "REFUND", "REVERSAL", "UNLOAD", "DECLINED"] as const;

/** From issuer webhooks, newest first. `amount` is in major units of `currency`. */
export type CardTransaction = {
  bridgecard_transaction_reference: string | null;
  client_transaction_reference: string | null;
  transaction_type: string | null;
  amount: string | null;
  currency: string | null;
  description: string | null;
  merchant_name: string | null;
  merchant_city: string | null;
  merchant_country: string | null;
  transaction_category: string | null;
  decline_reason: string | null;
  is_successful: boolean | null;
  is_settled: boolean | null;
  transaction_date: string | null;
  created_at: string;
};

export type CardOverview = {
  /** The mode these figures are for; absent when `livemode=all`. */
  livemode?: boolean | null;
  /** `by_currency` leaves out deleted cards. */
  cards: { total: number; active: number; frozen: number; blocked: number; deleted: number; by_currency: Record<string, number> };
  cardholders: number;
  payments: {
    processing: number;
    processing_over_30_minutes: number;
    failed_last_30_days: number;
    succeeded_last_30_days: Record<string, { count: number; wallet_ngn: string }>;
  };
  products_active: number;
};

export type Cardholder = {
  cardholder_id: string;
  user: CardUser | null;
  kyc_status: string | null;
  is_active: boolean;
  verification_error: string | null;
  livemode: boolean;
  card_count: number;
  created_at: string;
};
export type CardholderDetail = Cardholder & { cards: Card[] };

export type CardProduct = {
  id: number | string;
  name: string;
  key: string;
  currency: string;
  /** Minor units. */
  card_limit: number;
  /** Minor units, as stored (cents or kobo). */
  creation_fee: string;
  subsequent_creation_fee: string;
  initial_topup_amount: string;
  /** Minor units. */
  minimum_topup_amount?: string;
  /** Percentages, e.g. "1.00". */
  topup_fee_percentage?: string;
  withdrawal_fee_percentage?: string;
  transaction_fee_percentage?: string;
  foreign_transaction_fee_percentage?: string;
  /** Minor units. Kept for the issuer's records; not edited in the console. */
  penalty_fee?: string;
  maintenance_fee?: string;
  minimum_balance?: string;
  card_block_fee?: string;
  card_blocked_threshold?: string;
  card_delete_threshold?: string;
  card_delete_fee?: string;
  icon?: string | null;
  issuer: string | null;
  type: string | null;
  is_active: boolean;
  limit_display?: string | null;
  /** Active and its limit is in CARD_{currency}_LIMITS. */
  offered?: boolean;
  created_at?: string;
  updated_at?: string;
};
type ReadOnlyProductField = "id" | "limit_display" | "offered" | "created_at" | "updated_at" | "icon";
export type CardProductInput = Omit<CardProduct, ReadOnlyProductField>;

export type CardSetting = {
  key: string;
  value: string | null;
  default: string | null;
  overridden: boolean;
  help: string | null;
  rule: string | null;
};

export const PAYMENT_KINDS = ["create", "fund", "unload"] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];
export const PAYMENT_STATUSES = ["processing", "succeeded", "failed"] as const;

export type CardPayment = {
  reference: string;
  kind: string;
  status: string;
  user: CardUser | null;
  card_id: string | null;
  /** Major units, card currency. */
  amount: string | null;
  card_currency: string | null;
  fee: string | null;
  exchange_rate: string | null;
  /** Major units, NGN. */
  wallet_total: string | null;
  wallet_direction: string | null;
  provider_reference: string | null;
  livemode: boolean;
  created_at: string;
  updated_at?: string | null;
};
export type CardPaymentDetail = CardPayment & { quote?: unknown };

/** Someone who asked to be told when cards launch. */
export type WaitlistEntry = {
  id: number;
  customer: CardUser | null;
  currencies: string[];
  wants_usd: boolean;
  wants_ngn: boolean;
  comment: string;
  created_at: string;
  updated_at: string;
};
/** `usd`/`ngn` include `both`, so usd_only + ngn_only + both = total. */
export type WaitlistSummary = { total: number; usd: number; ngn: number; both: number; usd_only: number; ngn_only: number; with_comment: number };

export const WAITLIST_CURRENCIES = [
  { value: "usd", label: "Wants USD" },
  { value: "ngn", label: "Wants NGN" },
  { value: "both", label: "Wants both" },
];

export type ResolveInput = { outcome: "failed" | "succeeded"; confirm: string; reason: string; provider_card_id?: string };

// ─── Endpoints ──────────────────────────────────────────────────────────────

const CARDS = "/cards/";
const get = async <T>(path: string, q?: Query) => ((await apiClient(`${path}${toQuery(q ?? {})}`, { method: "GET" })) as Envelope<T>).data;
const send = async <T>(method: string, path: string, body?: unknown) => (await apiClient(path, { method, body })) as Envelope<T>;
const seg = (id: string | number) => encodeURIComponent(String(id));

export const getCardOverview = (q: { livemode?: string } = {}) => get<CardOverview>(`${CARDS}overview/`, q);

export type CardFilters = { search?: string; currency?: string; state?: string; user?: string; livemode?: string; page?: number };
export const listCards = (q: CardFilters) => get<Paginated<Card>>(CARDS, q);
export const getCard = (id: string, live = false) => get<CardDetail>(`${CARDS}${seg(id)}/`, live ? { live: "true" } : {});
export const listCardTransactions = (id: string, q: { type?: string; page?: number }) => get<Paginated<CardTransaction>>(`${CARDS}${seg(id)}/transactions/`, q);

export const CARD_ACTIONS = ["freeze", "unfreeze", "block", "unblock"] as const;
export type CardAction = (typeof CARD_ACTIONS)[number];
export const changeCard = (id: string, action: CardAction, reason: string) => send<CardDetail>("POST", `${CARDS}${seg(id)}/${action}/`, { reason });

/** Sets the failed-transaction count to 0. It doesn't unblock the card. */
export const resetCardFailures = (id: string, reason: string) => send<CardDetail>("POST", `${CARDS}${seg(id)}/reset-failures/`, { reason });
/** Deletes the card at the issuer. Refused (409) while a payment is processing or the card holds money. */
export const deleteCard = (id: string, reason: string) => send<CardDetail>("POST", `${CARDS}${seg(id)}/delete/`, { reason });
/** Owner or superadmin only: erases a deleted card's record and history. `confirm` must be the card id. */
export const wipeCard = (id: string, reason: string, confirm: string) =>
  send<{ card_id: string; transactions_removed: number }>("POST", `${CARDS}${seg(id)}/wipe/`, { reason, confirm });

export const getCardSettings = () => get<CardSetting[]>(`${CARDS}settings/`);
/** All-or-nothing; `null` resets a key to its default. */
export const updateCardSettings = (values: Record<string, string | null>) => send<CardSetting[]>("PATCH", `${CARDS}settings/`, { values });

export type CardholderFilters = { search?: string; kyc_status?: string; livemode?: string; page?: number };
export const listCardholders = (q: CardholderFilters) => get<Paginated<Cardholder>>(`${CARDS}cardholders/`, q);
export const getCardholder = (id: string) => get<CardholderDetail>(`${CARDS}cardholders/${seg(id)}/`);

export const listCardProducts = (q: { currency?: string; is_active?: string; page?: number } = {}) =>
  get<Paginated<CardProduct> | CardProduct[]>(`${CARDS}products/`, q).then(asPage);
export const getCardProduct = (id: string | number) => get<CardProduct>(`${CARDS}products/${seg(id)}/`);
export const createCardProduct = (body: CardProductInput) => send<CardProduct>("POST", `${CARDS}products/`, body);
export const updateCardProduct = (id: string | number, body: Partial<CardProductInput>) => send<CardProduct>("PATCH", `${CARDS}products/${seg(id)}/`, body);
export const deleteCardProduct = (id: string | number) => send<null>("DELETE", `${CARDS}products/${seg(id)}/`);

export type PaymentFilters = { kind?: string; status?: string; user?: string; card?: string; search?: string; older_than?: string; livemode?: string; page?: number };
export const listCardPayments = (q: PaymentFilters) => get<Paginated<CardPayment>>(`${CARDS}payments/`, q);
export const getCardPayment = (ref: string) => get<CardPaymentDetail>(`${CARDS}payments/${seg(ref)}/`);
/** Asks the issuer; changes nothing. */
export const requeryCardPayment = (ref: string) => send<Record<string, unknown>>("POST", `${CARDS}payments/${seg(ref)}/requery/`);
export const resolveCardPayment = (ref: string, body: ResolveInput) => send<CardPaymentDetail>("POST", `${CARDS}payments/${seg(ref)}/resolve/`, body);

export type WaitlistFilters = { currency?: string; has_comment?: string; search?: string; start_date?: string; end_date?: string; page?: number };
export const listWaitlist = (q: WaitlistFilters) => get<Paginated<WaitlistEntry>>(`${CARDS}waitlist/`, q);
/** Counts for the same filters as the list. */
export const getWaitlistSummary = (q: Omit<WaitlistFilters, "page">) => get<WaitlistSummary>(`${CARDS}waitlist/summary/`, q);
/** Every matching entry as a file (card-waitlist-YYYY-MM-DD.csv / .xlsx). */
export const exportWaitlist = (q: Omit<WaitlistFilters, "page">, format: "csv" | "xlsx") =>
  downloadExport(`${CARDS}waitlist/${toQuery(q)}`, format, "card-waitlist");

// ─── Helpers ────────────────────────────────────────────────────────────────

/** The products list may come paginated or as a plain list; treat both as a page. */
function asPage<T>(data: Paginated<T> | T[]): Paginated<T> {
  if (Array.isArray(data)) return { count: data.length, currentPage: 1, totalPages: 1, nextPage: null, previousPage: null, data } as Paginated<T>;
  return data;
}

/** What a card's flags add up to, for the actions it allows. */
export function cardStatus(c: Pick<Card, "state" | "is_frozen" | "blocked_due_to_fraud" | "blocked_for_multiple_failures">) {
  const deleted = c.state === "deleted";
  const blocked = !deleted && (c.state === "blocked" || c.blocked_due_to_fraud || c.blocked_for_multiple_failures);
  const frozen = !deleted && (c.is_frozen || c.state === "frozen");
  return { deleted, blocked, frozen };
}

/** Status changes a staff member can make on this card now (the server has the last word). */
export function cardActions(c: Parameters<typeof cardStatus>[0]): CardAction[] {
  const { deleted, blocked, frozen } = cardStatus(c);
  if (deleted) return [];
  if (blocked) return ["unblock"];
  return frozen ? ["unfreeze", "block"] : ["freeze", "block"];
}

/** Minor units (cents/kobo) → major. */
export const fromMinor = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n / 100 : null;
};
/** Major → minor, as an integer; null for blank or invalid input. */
export function toMinor(major: string): number | null {
  if (!major.trim()) return null;
  const n = Number(major);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** Money in a card currency, e.g. "$5,000.00" or "₦1,000,000.00". */
export function formatCardMoney(major: unknown, currency: string | null | undefined): string {
  const n = typeof major === "number" ? major : major === null || major === undefined || major === "" ? NaN : Number(major);
  if (!Number.isFinite(n)) return "—";
  const cur = (currency ?? "").toUpperCase();
  try {
    if (cur) return new Intl.NumberFormat(cur === "NGN" ? "en-NG" : "en-US", { style: "currency", currency: cur }).format(n);
  } catch {
    // Unknown currency code: fall through.
  }
  return `${cur ? `${cur} ` : ""}${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** What settling a payment does to the customer's NGN wallet (contract table). */
export function resolveEffect(kind: string, outcome: "failed" | "succeeded"): string {
  if (outcome === "failed") return kind === "unload" ? "No change to the wallet: nothing was credited." : "The customer's NGN wallet is refunded the wallet total.";
  if (kind === "unload") return "The customer's NGN wallet is credited the wallet total.";
  if (kind === "create") return "The card record is created and activated, and the customer is notified.";
  return "No change to the wallet: it was already debited.";
}

/** Setting groups, in the order the settings page shows them. */
export function settingGroup(key: string): string {
  if (key === "CARD_USD_TO_NGN_RATE") return "Exchange rate";
  if (/_LIMITS$/.test(key)) return "Limits offered to customers";
  if (/_FEE_(MODE|VALUE)$/.test(key) && /(DEPOSIT|WITHDRAWAL|TRANSACTION)/.test(key)) return "Fee rules";
  if (/(CREATION_FEE|INITIAL_TOPUP_AMOUNT)$/.test(key)) return "Creation fees and top-ups";
  return "Other";
}
export const SETTING_GROUPS = ["Exchange rate", "Limits offered to customers", "Creation fees and top-ups", "Fee rules", "Other"];
