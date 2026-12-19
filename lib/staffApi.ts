/**
 * Typed client for the staff API contract (api_contract.md):
 * admin users, roles, permissions, finance audit, banks and audit logs.
 */
import { apiClient, apiRequest, apiUpload, downloadExport, downloadFile } from "@/lib/api";
import { toQuery } from "@/lib/format";

type Query = Record<string, string | number | boolean | undefined | null>;

export type Envelope<T> = { message: string; data: T };

export type Paginated<T> = {
  count: number;
  currentPage: number;
  totalPages: number;
  nextPage: number | null;
  previousPage: number | null;
  data: T[];
};

export type Money = number;
export type ExportFormat = "csv" | "xlsx";
export type Mode = "set" | "add" | "remove";

async function get<T>(path: string, query?: Query): Promise<T> {
  const res = (await apiClient(`${path}${toQuery(query)}`, { method: "GET" })) as Envelope<T>;
  return res.data;
}

async function send<T>(method: string, path: string, body?: unknown): Promise<Envelope<T>> {
  return (await apiClient(path, { method, body })) as Envelope<T>;
}

/** Download an export for a GET endpoint with the given filters. */
export function exportFile(path: string, query: Query, format: ExportFormat, name: string) {
  return downloadExport(`${path}${toQuery(query)}`, format, name);
}

// ─── Enumerations (§18) ─────────────────────────────────────────────────────

export const PROVIDERS = ["9psb", "flutterwave", "interswitch"] as const;
export const CHANNELS = [
  "interbank_transfer", "p2p", "va_inflow", "wallet_inflow", "bill_airtime", "bill_data", "bill_other",
  "card_topup_local", "card_topup_intl", "refund", "manual_adjustment",
] as const;
export const DIRECTIONS = ["inflow", "outflow", "internal"] as const;
export const ENTRY_STATUSES = ["pending", "completed", "reversed", "failed"] as const;
export const SETTLEMENT_STATUSES = ["unsettled", "settled", "mismatch", "not_applicable"] as const;
/** `fixed`: 9PSB's ₦10.75 per bank transfer (PSB_TRANSFER_PROVIDER_FEE), whatever 9PSB reports. */
export const COST_SOURCES = ["fixed", "settlement", "response", "schedule", "unknown", "none"] as const;
export const PRODUCTS = ["transfers", "bills", "card_topups", "wallet_funding", "other"] as const;
export const P2P_ROUTES = ["9psb", "internal_ledger"] as const;
export const CARD_TYPES = ["VERVE", "VISA", "MASTERCARD", "AMEX", "DISCOVER", "CARD", "UNKNOWN"] as const;
export const EXCEPTION_TYPES = [
  "missing_internal", "missing_provider", "amount_mismatch", "fee_mismatch", "stuck_pending", "balance_variance",
] as const;
export const EXCEPTION_STATUSES = ["open", "resolved", "ignored"] as const;
export const ADJUSTMENT_TYPES = ["credit", "debit"] as const;
export const ADJUSTMENT_STATUSES = ["pending", "processing", "completed", "failed", "unknown"] as const;
export const ADMIN_ROLES = ["CTO", "COO", "CFO", "CMO"] as const;
export const DEPARTMENTS = ["technology", "operations", "finance", "marketing"] as const;
export const ACCOUNT_ROLES = [
  "static_va", "wallet_account", "merchant_disbursement", "operational", "flutterwave_balance", "interswitch_merchant",
] as const;
export const ENTRY_KINDS = ["principal", "refund"] as const;
export const SETTLEMENT_SOURCES = ["upload", "api"] as const;
export const SETTLEMENT_BATCH_STATUSES = ["parsed", "reconciled", "failed"] as const;
export const MATCH_STATUSES = ["unmatched", "matched", "amount_mismatch", "missing_internal"] as const;
export const FEE_TYPES = ["flat", "percent", "percent_capped"] as const;

// ─── Set password (§4.5, public) ────────────────────────────────────────────

export async function setPassword(body: { uid: string; token: string; password: string; confirm_password: string }) {
  return (await apiClient("/admin/set-password/", { method: "POST", body })) as { message: string };
}

// ─── Admin users (§4) ───────────────────────────────────────────────────────

export type RoleRef = { id: number; name: string };

export type AdminProfile = {
  role: string | null;
  label: string;
  departments: string[];
  is_active: boolean;
  is_suspended: boolean;
  is_on_leave: boolean;
  created_at: string;
  updated_at: string;
};

export type AdminUser = {
  id: number;
  email: string;
  username: string;
  first_name: string;
  last_name: string;
  phone_number: string | null;
  is_active: boolean;
  is_superuser: boolean;
  /** The account that owns the console. Listed first, in gold. */
  is_owner?: boolean;
  invitation_pending: boolean;
  last_login: string | null;
  date_joined: string;
  profile: AdminProfile | null;
  roles: RoleRef[];
  permissions: string[];
  effective_permissions?: string[];
};

export type AdminUserFilters = {
  page?: number;
  page_size?: number;
  search?: string;
  is_active?: string;
  role?: string;
  group?: string | number;
  invitation_pending?: string;
};

export type InviteAdminPayload = {
  email: string;
  first_name: string;
  last_name: string;
  phone_number?: string;
  role?: string;
  label?: string;
  departments?: string[];
  roles?: number[];
  permissions?: (string | number)[];
};

export type UpdateAdminPayload = Partial<{
  first_name: string;
  last_name: string;
  phone_number: string;
  role: string | null;
  label: string;
  departments: string[];
  is_active: boolean;
  is_suspended: boolean;
  is_on_leave: boolean;
}>;

export const listAdminUsers = (q: AdminUserFilters = {}) => get<Paginated<AdminUser>>("/admin/", q);
export const getAdminUser = (id: number | string) => get<AdminUser>(`/admin/${id}/`);
export const inviteAdminUser = (body: InviteAdminPayload) => send<AdminUser>("POST", "/admin/", body);
export const updateAdminUser = (id: number | string, body: UpdateAdminPayload) =>
  send<AdminUser>("PATCH", `/admin/${id}/`, body);
export const resendInvite = (id: number | string) => send<undefined>("POST", `/admin/${id}/resend-invite/`);
export const setAdminRoles = (id: number | string, roles: number[], mode: Mode = "set") =>
  send<AdminUser>("POST", `/admin/${id}/roles/`, { roles, mode });
export const setAdminPermissions = (id: number | string, permissions: (string | number)[], mode: Mode = "add") =>
  send<AdminUser>("POST", `/admin/${id}/permissions/`, { permissions, mode });

// ─── Roles (§5) ─────────────────────────────────────────────────────────────

export type RoleMember = { id: number; email: string; first_name: string; last_name: string };

export type Role = {
  id: number;
  name: string;
  permission_list: string[];
  member_count: number;
  members?: RoleMember[];
};

export const listRoles = (q: { page?: number; page_size?: number; search?: string } = {}) =>
  get<Paginated<Role>>("/roles/", q);
export const getRole = (id: number | string) => get<Role>(`/roles/${id}/`);
export const createRole = (body: { name: string; permissions?: (string | number)[] }) =>
  send<Role>("POST", "/roles/", body);
export const updateRole = (id: number | string, body: { name?: string; permissions?: (string | number)[] }) =>
  send<Role>("PATCH", `/roles/${id}/`, body);
export const deleteRole = (id: number | string) => send<undefined>("DELETE", `/roles/${id}/`);
export const setRoleMembers = (id: number | string, user_ids: number[], mode: "add" | "remove") =>
  send<Role>("POST", `/roles/${id}/members/`, { user_ids, mode });

// ─── Permission catalogue (§6) ──────────────────────────────────────────────

export type Permission = {
  id: number;
  permission: string;
  name: string;
  codename: string;
  app_label: string;
  model: string;
};

export const listPermissions = (q: { page?: number; page_size?: number; app_label?: string; search?: string } = {}) =>
  get<Paginated<Permission>>("/permissions/", q);

/** The whole permission catalogue, following pagination. */
export async function listAllPermissions(): Promise<Permission[]> {
  const all: Permission[] = [];
  for (let page = 1; page <= 50; page++) {
    const res = await listPermissions({ page, page_size: 500 });
    all.push(...res.data);
    if (!res.nextPage) break;
  }
  return all;
}

// ─── Finance audit: reports (§7) ────────────────────────────────────────────

const FA = "/finance-audit";

export type Period = { from: string; to: string };
export type MetricRow = Record<string, number | string | null | Record<string, number>>;
export type Report = { totals: MetricRow; breakdown: MetricRow[]; period: Period };

export type DateRange = { from?: string; to?: string };

export type SummaryFilters = DateRange & {
  provider?: string;
  channel?: string;
  direction?: string;
  group_by?: string;
};

export type FloatPosition = {
  provider_balances: {
    provider: string;
    account_role: string;
    account_number: string;
    balance: Money;
    taken_at: string;
  }[];
  provider_total: Money;
  customer_liability: {
    wallet_ledger_balance: Money;
    pending_debits: Money;
    cashback_balance: Money;
    total: Money;
  };
  variance: Money;
};

export const SUMMARY_PATH = `${FA}/reports/summary/`;
export const TREND_PATH = `${FA}/reports/trend/`;
export const BILLS_PATH = `${FA}/reports/bills/`;

export const getFinanceSummary = (q: SummaryFilters) => get<Report>(SUMMARY_PATH, q);
export const getFinanceTrend = (q: DateRange & { provider?: string }) => get<MetricRow[]>(TREND_PATH, q);
export const getFloatPosition = () => get<FloatPosition>(`${FA}/reports/float-position/`);

// ─── Finance audit: 9PSB remittance to the settlement account (§7) ──────────

export const REMITTANCE_STATUSES = ["matched", "short", "over", "not_captured"] as const;
export type RemittanceStatus = (typeof REMITTANCE_STATUSES)[number];

/** The fee money for one day (or channel): what 9PSB owes the settlement account. */
export type RemittanceFigures = {
  count: number;
  /** Transfers of ₦10,000 or more, which paid ₦50 stamp duty. */
  with_stamp_duty_count: number;
  amount: Money;
  customer_paid: Money;
  customer_fee: Money;
  provider_fee: Money;
  eldorado_fee: Money;
  stamp_duty: Money;
  remittance_due: Money;
  /** Transfers where 9PSB's own response reported a charge other than ₦10.75. */
  provider_fee_mismatch_count: number;
};

/** The settlement account's 9PSB statement and balance for one day. */
export type SettlementAccountDay = {
  number: string;
  status: "captured" | "failed";
  error: string | null;
  opening_balance: Money | null;
  closing_balance: Money | null;
  credits_count: number;
  credits_amount: Money;
  fee_credits_count: number;
  fee_credits_amount: Money;
  debits_count: number;
  debits_amount: Money;
  /** The statement hit 9PSB's 10,000-row limit: figures may be low. */
  statement_truncated: boolean;
  /** opening − the previous day's closing. Should be 0. */
  continuity_gap: Money | null;
  captured_at: string | null;
};

export type RemittanceDay = RemittanceFigures & {
  date: string;
  by_channel: (RemittanceFigures & { channel: string })[];
  remittance: {
    due: Money;
    /** null until the day is captured. */
    received: Money | null;
    fee_credits_count: number | null;
    variance: Money | null;
    status: RemittanceStatus;
  };
  /** null until the day is captured. */
  settlement_account: SettlementAccountDay | null;
};

export type RemittanceReport = {
  period: Period;
  settlement_account: string;
  rates: { transfer_fee: number; provider_fee: number; eldorado_fee: number; stamp_duty: number; stamp_duty_threshold: number };
  totals: Partial<RemittanceFigures> & {
    received: Money | null;
    variance: Money | null;
    days_captured: number;
    days_short: number;
    days_over: number;
  };
  opening_balance: Money | null;
  closing_balance: Money | null;
  days: RemittanceDay[];
};

export const REMITTANCE_PATH = `${FA}/reports/remittance/`;
export const getRemittance = (q: DateRange) => get<RemittanceReport>(REMITTANCE_PATH, q);
/** Read the settlement account's statement and balance for one day now (default yesterday). Needs manage_financial_audit. */
export const captureRemittanceDay = (date?: string) => send<RemittanceDay>("POST", `${FA}/reports/remittance/capture/`, date ? { date } : {});

// ─── Finance audit: bills (§8) ──────────────────────────────────────────────

export type BillFilters = DateRange & { provider?: string; category?: string; group_by?: string };
export const getBillsReport = (q: BillFilters) => get<Report>(BILLS_PATH, q);

// ─── Finance audit: economics and hubs (§7) ─────────────────────────────────

/** The same money breakdown at every level of the economics report. */
export type EconomicsRow = {
  count: number;
  amount: Money;
  customer_paid: Money;
  /** The whole fee the customer was charged (bank transfer: ₦20). */
  customer_fee?: Money;
  /** What the provider charged (bank transfer: 9PSB's fixed ₦10.75). */
  provider_fee: Money;
  /** Eldorado's share of the fee: customer_fee − provider_fee (bank transfer: ₦9.25). */
  eldorado_fee: Money;
  /** What the provider owes us: 9PSB's ₦9.25 per transfer, or the Flutterwave bill commission. */
  remittance_due?: Money;
  provider_commission: Money;
  /** eldorado_fee + provider_commission. */
  eldorado_commission: Money;
  vat_on_provider_fee: Money;
  /** Same as eldorado_commission now; kept for older screens. */
  eldorado_after_provider_fee: Money;
  stamp_duty: Money;
  cashback_cost: Money;
  agent_commission: Money;
  net_profit: Money;
  eldorado_margin_rate: number | null;
  provider_fee_rate: number | null;
  pending_count: number;
  pending_amount: Money;
  failed_count: number;
  failed_amount: Money;
  unknown_provider_fee_count: number;
};

type WithTotals = { totals: EconomicsRow };

export type Economics = {
  totals: EconomicsRow;
  by_product: (EconomicsRow & { product: string })[];
  transfers: WithTotals & {
    interbank: WithTotals & { by_provider: (EconomicsRow & { provider: string })[] };
    p2p: WithTotals & { by_route: (EconomicsRow & { route: string })[] };
  };
  bills: WithTotals & {
    by_provider: (WithTotals & { provider: string; biller_types: (EconomicsRow & { biller_type: string })[] })[];
  };
  card_topups: WithTotals & {
    by_provider: (WithTotals & { provider: string; card_types: (EconomicsRow & { card_type: string })[] })[];
  };
  wallet_funding: WithTotals & { by_channel: (EconomicsRow & { channel: string })[] };
  other: WithTotals & { by_channel: (EconomicsRow & { channel: string })[] };
  lines: (EconomicsRow & { product: string; channel: string; provider: string; category: string })[];
  period: Period;
};

export const ECONOMICS_PATH = `${FA}/reports/economics/`;
export const getEconomics = (q: DateRange & { provider?: string }) => get<Economics>(ECONOMICS_PATH, q);

// ─── Finance audit: bill payment audit (§8, `bills/`) ───────────────────────

export const BILL_PROVIDERS = ["9psb", "flutterwave"] as const;
export const BILLER_TYPES = [
  "AIRTIME", "DATA", "ELECTRICITY", "CABLE_TV", "INTERNET", "BETTING", "EDUCATION", "TRANSPORT", "GOVERNMENT",
  "WATER", "OTHER", "UNCATEGORISED",
] as const;

const BA = `${FA}/bills`;
export const BILL_AUDIT_SUMMARY_PATH = `${BA}/summary/`;
export const BILL_AUDIT_BILLERS_PATH = `${BA}/billers/`;
export const BILL_AUDIT_TXN_PATH = `${BA}/transactions/`;
export const BILL_AUDIT_EXCEPTIONS_PATH = `${BA}/exceptions/`;

export type BillAuditFilters = DateRange & { provider?: string; biller_type?: string; biller?: string };

/** One provider × biller type (or provider × type × biller) row. Rates are percentages, null when nothing was spent. */
export type BillAuditRow = {
  provider?: string;
  category?: string;
  biller?: string;
  count: number;
  total_spent: Money;
  /** What customers were debited: total_spent plus our fee. */
  customer_paid?: Money;
  customer_fee: Money;
  provider_commission: Money;
  revenue: Money;
  provider_cost: Money;
  gross_profit: Money;
  cashback_cost: Money;
  net_profit: Money;
  commission_rate: number | null;
  cost_rate: number | null;
  net_margin_rate: number | null;
  failure_rate: number | null;
  average_bill: Money | null;
  settled_count: number;
  settled_amount: Money;
  unsettled_count: number;
  unsettled_amount: Money;
  mismatch_count: number;
  pending_count: number;
  pending_amount: Money;
  failed_count: number;
  failed_amount: Money;
  unknown_cost_count: number;
};

export type BillProviderComparison = {
  biller_type: string;
  providers: (Pick<BillAuditRow, "count" | "total_spent" | "net_profit" | "commission_rate" | "cost_rate" | "net_margin_rate" | "failure_rate"> & { provider: string })[];
  best_provider: string | null;
};

export type BillAuditSummary = {
  totals: BillAuditRow;
  by_provider: BillAuditRow[];
  by_biller_type: BillAuditRow[];
  matrix: BillAuditRow[];
  comparison: BillProviderComparison[];
  open_exceptions: { provider: string; type: string; count: number }[];
  uncategorised_count: number;
  period: Period;
};

export type BillAuditEntry = JournalEntry & {
  biller_type: string;
  customer_account: string | null;
  biller_code: string | null;
  cashback_used: Money | null;
};

export type BillAuditEntryDetail = BillAuditEntry & { settlement_lines: SettlementLine[]; exceptions: ReconException[] };

export type BillAuditTxnFilters = BillAuditFilters & {
  page?: number;
  page_size?: number;
  status?: string;
  settlement_status?: string;
  reference?: string;
  min_amount?: string;
  max_amount?: string;
};

export type BillerCatalogueEntry = {
  id: number;
  provider: string;
  biller_code: string;
  biller_name: string;
  provider_category: string;
  biller_type: string;
  type_locked: boolean;
  updated_at: string;
};

export const getBillAuditSummary = (q: BillAuditFilters) => get<BillAuditSummary>(BILL_AUDIT_SUMMARY_PATH, q);
export const getBillAuditBillers = (q: BillAuditFilters) =>
  get<{ period: Period; count: number; billers: BillAuditRow[] }>(BILL_AUDIT_BILLERS_PATH, q);
export const listBillAuditTransactions = (q: BillAuditTxnFilters) => get<Paginated<BillAuditEntry>>(BILL_AUDIT_TXN_PATH, q);
export const getBillAuditTransaction = (id: number | string) => get<BillAuditEntryDetail>(`${BILL_AUDIT_TXN_PATH}${id}/`);
export const listBillAuditExceptions = (q: { page?: number; page_size?: number; status?: string; type?: string; provider?: string }) =>
  get<Paginated<ReconException>>(BILL_AUDIT_EXCEPTIONS_PATH, q);
export const resolveBillAuditException = (
  id: number | string,
  body: { status: "resolved" | "ignored"; resolution_note: string },
) => send<ReconException>("POST", `${BILL_AUDIT_EXCEPTIONS_PATH}${id}/resolve/`, body);
export const pullBillSettlements = (body: { settlement_date?: string; providers?: string[] }) =>
  send<{ task_id: string; settlement_date: string; providers: string[] }>("POST", `${BA}/pull/`, body);
export const listBillerCatalogue = (q: { page?: number; page_size?: number; provider?: string; biller_type?: string; search?: string }) =>
  get<Paginated<BillerCatalogueEntry>>(`${BA}/catalogue/`, q);
export const listBillerTypes = () => get<{ value: string; label: string }[]>(`${BA}/biller-types/`);
export const refreshBillerCatalogue = () => send<{ task_id: string }>("POST", `${BA}/refresh-billers/`);

// ─── Finance audit: Interswitch (§9) ────────────────────────────────────────

export const INTERSWITCH_SUMMARY_PATH = `${FA}/interswitch/summary/`;
export const INTERSWITCH_TXN_PATH = `${FA}/interswitch/transactions/`;

export const getInterswitchSummary = (q: DateRange & { group_by?: string }) =>
  get<Report>(INTERSWITCH_SUMMARY_PATH, q);

export type InterswitchTxnFilters = DateRange & {
  page?: number;
  page_size?: number;
  status?: string;
  settlement_status?: string;
  reference?: string;
};

// ─── Finance audit: journal (§12) ───────────────────────────────────────────

export type JournalEntry = {
  id: number;
  source_type: string;
  source_object_id: number;
  kind: string;
  provider: string;
  account_role: string;
  channel: string;
  category: string;
  biller: string;
  direction: string;
  user: number | null;
  user_email: string | null;
  our_reference: string;
  provider_reference: string;
  session_id: string;
  gross_amount: Money;
  /** Everything the customer parted with (see reports/economics/). 0 on entries synced before the field existed. */
  customer_paid?: Money;
  customer_fee: Money;
  provider_cost: Money;
  /** customer_fee − provider_cost (bank transfer: ₦9.25). */
  eldorado_fee?: Money;
  /** What the provider owes us for this entry (9PSB: ₦9.25; Flutterwave bills: the commission). */
  remittance_due?: Money;
  /** The provider's own figure for its charge; on a bank transfer anything but ₦10.75 raises a fee_mismatch exception. */
  reported_provider_fee?: Money | null;
  provider_cost_source: string;
  scheduled_cost: Money;
  provider_commission: Money;
  stamp_duty: Money;
  vat: Money;
  cashback_cost: Money;
  agent_commission: Money;
  net_profit: Money;
  status: string;
  settlement_status: string;
  settled_amount: Money | null;
  settled_at: string | null;
  occurred_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  // Interswitch transactions add these two:
  remitted_to_customer?: Money;
  expected_settlement?: Money;
};

export type SettlementLine = {
  id: number;
  batch: number;
  provider_reference: string;
  our_reference: string;
  session_id: string;
  direction: string;
  amount: Money;
  fee: Money;
  commission: Money;
  settled_amount: Money;
  txn_date: string | null;
  raw: Record<string, unknown>;
  match_status: string;
  matched_entry: number | null;
};

export type ReconException = {
  id: number;
  type: string;
  provider: string;
  entry: number | null;
  entry_reference: string | null;
  line: number | null;
  reference: string;
  expected: Money | null;
  actual: Money | null;
  variance: Money | null;
  detail: Record<string, unknown>;
  status: string;
  resolved_by: number | null;
  resolved_by_email: string | null;
  resolution_note: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type JournalEntryDetail = JournalEntry & {
  source_record: Record<string, unknown> | null;
  settlement_lines: SettlementLine[];
  exceptions: ReconException[];
};

export type JournalFilters = {
  page?: number;
  page_size?: number;
  provider?: string;
  channel?: string;
  category?: string;
  direction?: string;
  status?: string;
  settlement_status?: string;
  account_role?: string;
  provider_cost_source?: string;
  kind?: string;
  user?: string;
  date_from?: string;
  date_to?: string;
  min_amount?: string;
  max_amount?: string;
  reference?: string;
};

export const JOURNAL_PATH = `${FA}/transactions/`;

export const listInterswitchTransactions = (q: InterswitchTxnFilters) =>
  get<Paginated<JournalEntry>>(INTERSWITCH_TXN_PATH, q);
export const listJournal = (q: JournalFilters) => get<Paginated<JournalEntry>>(JOURNAL_PATH, q);
export const getJournalEntry = (id: number | string) => get<JournalEntryDetail>(`${JOURNAL_PATH}${id}/`);

// ─── Finance audit: 9PSB live (§10) ─────────────────────────────────────────

export type NinePsbAccount = { number: string; role: string };

export type NinePsbStatement = {
  account: NinePsbAccount;
  period: Period;
  count: number;
  limit: number;
  truncated: boolean;
  totals: {
    credit_count: number;
    credit_amount: Money;
    debit_count: number;
    debit_amount: Money;
    fees: Money;
    unmatched_count: number;
  };
  transactions: {
    provider_reference: string;
    our_reference: string;
    session_id: string;
    direction: string;
    amount: Money;
    fee: Money;
    txn_date: string | null;
    matched_entry_id: number | null;
  }[];
  raw: Record<string, unknown>[];
  parse_error: string | null;
};

export type NinePsbBalance = {
  account: NinePsbAccount;
  available_balance: Money;
  ledger_balance: Money;
  name: string;
  status: string;
  raw: Record<string, unknown>;
};

export const NINEPSB_TXN_PATH = `${FA}/ninepsb/transactions/`;
export const getNinePsbStatement = (q: DateRange & { account?: string; limit?: number | string }) =>
  get<NinePsbStatement>(NINEPSB_TXN_PATH, q);
export const getNinePsbBalance = (account?: string) => get<NinePsbBalance>(`${FA}/ninepsb/balance/`, { account });

// ─── Finance audit: wallet adjustments (§11) ────────────────────────────────

export type WalletAdjustment = {
  id: number;
  type: "credit" | "debit";
  status: string;
  user: number | null;
  user_email: string | null;
  account_number: string;
  amount: Money;
  transaction_id: string;
  reason: string;
  update_ledger: boolean;
  ledger_updated: boolean;
  provider_response: Record<string, unknown>;
  confirmation_response: Record<string, unknown>;
  error: string;
  requested_by: number | null;
  requested_by_email: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

export type AdjustmentPayload = {
  account_number: string;
  amount: number;
  reason: string;
  update_ledger: boolean;
  idempotency_key: string;
};

export type AdjustmentFilters = {
  page?: number;
  page_size?: number;
  type?: string;
  status?: string;
  account_number?: string;
  user?: string;
  requested_by?: string;
  update_ledger?: string;
};

export const listWalletAdjustments = (q: AdjustmentFilters) =>
  get<Paginated<WalletAdjustment>>(`${FA}/wallet-adjustments/`, q);
export const getWalletAdjustment = (id: number | string) => get<WalletAdjustment>(`${FA}/wallet-adjustments/${id}/`);
export const requeryWalletAdjustment = (id: number | string) =>
  send<WalletAdjustment>("POST", `${FA}/wallet-adjustments/${id}/requery/`);

/**
 * Credit or debit a wallet. The HTTP status matters: 201 completed, 202 not yet
 * confirmed (do not resend; requery), 200 duplicate idempotency key. A 502 is
 * thrown as ApiError with the failed adjustment in `body.errors`.
 */
export async function adjustWallet(type: "credit" | "debit", body: AdjustmentPayload) {
  const res = await apiRequest<Envelope<WalletAdjustment>>(`${FA}/wallet-adjustments/${type}/`, {
    method: "POST",
    body,
  });
  return { status: res.status, message: res.body.message, adjustment: res.body.data };
}

// ─── Finance audit: settlements, exceptions, fee schedules (§12) ────────────

export type SettlementBatch = {
  id: number;
  provider: string;
  settlement_date: string;
  source: string;
  file: string | null;
  uploaded_by: number | null;
  total_count: number;
  total_amount: Money;
  total_fee: Money;
  total_settled: Money;
  status: string;
  errors: unknown[];
  created_at: string;
  reconciled_at: string | null;
  match_counts: Record<string, number>;
};

export type SettlementDetail = Paginated<SettlementLine> & { batch: SettlementBatch };

export const SETTLEMENTS_PATH = `${FA}/settlements/`;

export const listSettlements = (q: {
  page?: number;
  page_size?: number;
  provider?: string;
  source?: string;
  status?: string;
  settlement_date?: string;
}) => get<Paginated<SettlementBatch>>(SETTLEMENTS_PATH, q);
export const getSettlement = (id: number | string, q: { page?: number; page_size?: number; match_status?: string }) =>
  get<SettlementDetail>(`${SETTLEMENTS_PATH}${id}/`, q);
export const reconcileSettlement = (id: number | string) =>
  send<Record<string, unknown>>("POST", `${SETTLEMENTS_PATH}${id}/reconcile/`);
export const pullSettlements = (body: { settlement_date?: string; providers?: string[] }) =>
  send<{ task_id: string; settlement_date: string }>("POST", `${SETTLEMENTS_PATH}pull/`, body);

export async function uploadSettlement(input: {
  provider: string;
  settlement_date: string;
  file: File;
  column_map?: string;
  reconcile: boolean;
}) {
  const form = new FormData();
  form.append("provider", input.provider);
  form.append("settlement_date", input.settlement_date);
  form.append("file", input.file);
  if (input.column_map?.trim()) form.append("column_map", input.column_map.trim());
  form.append("reconcile", String(input.reconcile));
  const res = await apiUpload<Envelope<{ batch: SettlementBatch; reconciliation: Record<string, unknown> | null }>>(
    `${SETTLEMENTS_PATH}upload/`,
    form,
  );
  return res.body;
}

export const EXCEPTIONS_PATH = `${FA}/exceptions/`;

export type ExceptionFilters = {
  page?: number;
  page_size?: number;
  type?: string;
  provider?: string;
  status?: string;
  reference?: string;
  date_from?: string;
  date_to?: string;
};

export const listExceptions = (q: ExceptionFilters) => get<Paginated<ReconException>>(EXCEPTIONS_PATH, q);
export const getException = (id: number | string) => get<ReconException>(`${EXCEPTIONS_PATH}${id}/`);
export const resolveException = (id: number | string, body: { status: "resolved" | "ignored"; resolution_note: string }) =>
  send<ReconException>("POST", `${EXCEPTIONS_PATH}${id}/resolve/`, body);

export type FeeSchedule = {
  id: number;
  provider: string;
  service: string;
  fee_type: string;
  flat_amount: Money;
  percent: number | string;
  cap: Money | null;
  min_amount: Money | null;
  max_amount: Money | null;
  is_commission: boolean;
  vat_rate: number | string;
  effective_from: string;
  effective_to: string | null;
  /** Comma-separated biller keywords; empty applies to every biller no keyword row matches. */
  biller_match?: string;
  note: string;
  created_by: number | null;
  created_at: string;
};

export type FeeSchedulePayload = {
  provider: string;
  service: string;
  fee_type: string;
  flat_amount?: string;
  percent?: string;
  cap?: string | null;
  min_amount?: string | null;
  max_amount?: string | null;
  is_commission: boolean;
  vat_rate?: string;
  biller_match?: string;
  effective_from?: string;
  note?: string;
};

export const listFeeSchedules = (q: {
  page?: number;
  page_size?: number;
  provider?: string;
  service?: string;
  is_commission?: string;
}) => get<Paginated<FeeSchedule>>(`${FA}/fee-schedules/`, q);
export const getFeeSchedule = (id: number | string) => get<FeeSchedule>(`${FA}/fee-schedules/${id}/`);
export const createFeeSchedule = (body: FeeSchedulePayload) => send<FeeSchedule>("POST", `${FA}/fee-schedules/`, body);
export const updateFeeSchedule = (id: number | string, body: { effective_to?: string | null; note?: string }) =>
  send<FeeSchedule>("PATCH", `${FA}/fee-schedules/${id}/`, body);

// ─── Banks (§13) ────────────────────────────────────────────────────────────

export type Bank = {
  id: number;
  name: string;
  code: string;
  nipBankCode: string | null;
  ussdTemplate: string | null;
  baseUssdCode: string | null;
  transferUssdTemplate: string | null;
  bankId: string | number | null;
  image_url: string | null;
};

export type BankRefreshResult = { created: number; updated: number; skipped: number; total: number };

export const listBanks = (search?: string) => get<{ count: number; banks: Bank[] }>("/banks/", { search });
export const refreshBanks = () => send<BankRefreshResult>("POST", "/banks/refresh/");

// ─── Configuration (§15) ────────────────────────────────────────────────────

export type ConfigValue = string | number | (string | number)[] | null;

export type ConfigSetting = {
  key: string;
  category: string;
  type: string;
  description: string;
  /** What PATCH accepts, as human-readable help text. */
  format: string;
  value: ConfigValue;
  source: "database" | "environment" | "default";
  default: ConfigValue;
  overridden: boolean;
  /** False for read-only settings (the AWS storage settings): PATCH and reset return 400. */
  editable: boolean;
  updated_at: string | null;
};

export const listConfig = (q: { category?: string; search?: string } = {}) =>
  get<{ count: number; categories: string[]; settings: ConfigSetting[] }>("/config/", q);
export const getConfigSetting = (key: string) => get<ConfigSetting>(`/config/${encodeURIComponent(key)}/`);
export const updateConfigSetting = (key: string, value: ConfigValue) =>
  send<ConfigSetting>("PATCH", `/config/${encodeURIComponent(key)}/`, { value });
export const resetConfigSetting = (key: string) =>
  send<ConfigSetting>("POST", `/config/${encodeURIComponent(key)}/reset/`);

// ─── Providers (§16) ────────────────────────────────────────────────────────

export type ProviderBalanceAccount = {
  label: string;
  currency: string;
  available: Money | null;
  ledger?: Money | null;
  /** 9PSB only, masked. */
  account?: string;
  /** AWS SES only. */
  used?: Money;
  limit?: Money;
  max_send_rate_per_second?: number | null;
};

export type ProviderBalance = {
  status: "live" | "cached" | "unavailable" | "not_supported";
  checked_at?: string;
  accounts: ProviderBalanceAccount[];
  /** Safe reason when `unavailable`. */
  error?: string;
  /** Why there is no balance, when `not_supported`. */
  note?: string;
};

export type ProviderAlert = { provider: string; level: "error" | "warning"; message: string };

export type ProviderInfo = {
  key: string;
  name: string;
  category: string;
  used_for: string[];
  in_use: boolean;
  configured: boolean;
  dashboard_url: string | null;
  balance: ProviderBalance | null;
  messaging?: { position_in_failover: number | null; in_cooldown: boolean };
};

export type ProviderDetail = ProviderInfo & {
  settings: { key: string; value: ConfigValue }[];
  activity: {
    count: number;
    volume: Money;
    failed: number;
    pending: number;
    last_transaction_at: string | null;
    period_days?: number;
  } | null;
  alerts: ProviderAlert[];
};

export const listProviders = (q: { category?: string; in_use?: string; refresh?: boolean } = {}) =>
  get<{ count: number; categories: string[]; alerts: ProviderAlert[]; providers: ProviderInfo[] }>("/providers/", {
    ...q,
    refresh: q.refresh ? "true" : undefined,
  });
export const getProvider = (key: string, refresh = false) =>
  get<ProviderDetail>(`/providers/${encodeURIComponent(key)}/`, { refresh: refresh ? "true" : undefined });

// ─── Account tiers (§17) ────────────────────────────────────────────────────

export const TIERS = ["tier0", "tier1", "tier2", "tier3"] as const;

/** Naira as strings; null means unlimited. */
export type TierLimits = {
  tier?: string;
  single_transfer: string | null;
  daily_transfer: string | null;
  max_balance: string | null;
  single_inflow: string | null;
  single_airtime: string | null;
  daily_airtime: string | null;
  single_betting: string | null;
  daily_betting: string | null;
};

export type TierInfo = { tier: string; limits: TierLimits; requirements: string[]; customers: number };

export type CustomerTier = {
  tier: string;
  limits: TierLimits;
  requirements: string[];
  next_tier: string | null;
  next_tier_requirements: string[];
  used_today: { transfers: string; bills: string; total: string; airtime: string; betting: string };
  remaining_today: { transfers: string | null; airtime: string | null; betting: string | null };
  user: { id: number; email: string; name: string };
  account: { balance: string; balance_cap: string | null; over_cap: boolean; outbound_locked: boolean; lock_reason: string | null } | null;
};

export type LockedAccount = { user_id: number; email: string; tier: string; balance: string; balance_cap: string | null };

export const listTiers = () => get<{ tiers: TierInfo[]; locked_for_balance_cap: number; note?: string }>("/tiers/");
export const getCustomerTier = (userId: number | string) => get<CustomerTier>(`/tiers/users/${userId}/`);
export const downgradeCustomerTier = (userId: number | string, body: { tier: string; reason: string }) =>
  send<CustomerTier>("POST", `/tiers/users/${userId}/downgrade/`, body);
export const refreshCustomerTier = (userId: number | string) => send<CustomerTier>("POST", `/tiers/users/${userId}/refresh/`);
export const listLockedAccounts = (q: { page?: number; page_size?: number } = {}) =>
  get<Paginated<LockedAccount>>("/tiers/locked-accounts/", q);

// ─── Email broadcasts (email_broadcast_api_contract.md) ──────────────────────

export const BROADCAST_STATUSES = ["draft", "sending", "sent", "cancelled"] as const;
export const RECIPIENT_STATUSES = ["pending", "sent", "failed", "skipped"] as const;
export const DELIVERY_FILTERS = [
  "delivered", "opened", "clicked", "bounced", "complained", "delayed", "rejected", "no_report",
] as const;

export type BroadcastStatus = (typeof BROADCAST_STATUSES)[number];
export type StaffRef = { id: number; name: string; email: string } | null;

export type BroadcastListItem = {
  id: number;
  subject: string;
  preheader: string;
  status: BroadcastStatus;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  created_by: StaffRef;
  sent_by: StaffRef;
  created_at: string;
  updated_at: string;
  send_started_at: string | null;
  finished_at: string | null;
  cancelled_at: string | null;
};

/** The builder's own JSON; the server stores it as-is. */
export type BroadcastDesign = Record<string, unknown> | null;

export type Broadcast = BroadcastListItem & { html: string; design: BroadcastDesign };

export type BroadcastDraft = { subject?: string; preheader?: string; html?: string; design?: BroadcastDesign };

export type BroadcastPreview = {
  subject: string;
  html: string;
  text: string;
  size_bytes: number;
  warnings: string[];
  placeholders: string[];
};

export type BroadcastRecipient = {
  id: number;
  email: string;
  name: string;
  status: "pending" | "sent" | "failed" | "skipped";
  error: string;
  sent_at: string | null;
  delivery_status: string;
  delivered_at: string | null;
  bounce_type: string;
  bounced_at: string | null;
  complained_at: string | null;
  opened_at: string | null;
  open_count: number;
  clicked_at: string | null;
  click_count: number;
  last_event_at: string | null;
};

export type BroadcastStats = {
  status: BroadcastStatus;
  events_enabled: boolean;
  recipients: { total: number; pending: number; sent: number; failed: number; skipped: number };
  progress: { processed: number; percent: number; preparing_recipients: boolean };
  speed: {
    configured_per_second: number;
    last_minute: number;
    per_minute_last_5_minutes: number | null;
    average_per_minute: number | null;
    eta_seconds: number | null;
    started_at: string | null;
    first_sent_at: string | null;
    last_sent_at: string | null;
    finished_at: string | null;
    duration_seconds: number | null;
  };
  stuck: {
    stalled: boolean;
    last_activity_at: string | null;
    stalled_for_seconds: number;
    pending: number;
    failed: number;
    delayed: number;
    no_delivery_report: number | null;
  };
  delivery: {
    delivered: number; bounced: number; hard_bounced: number; soft_bounced: number;
    complained: number; rejected: number; delayed: number;
  };
  engagement: { opened: number; clicked: number; opens: number; clicks: number; unsubscribed: number };
  rates: Record<
    "delivery_rate" | "bounce_rate" | "complaint_rate" | "open_rate" | "click_rate" | "click_to_open_rate"
    | "unsubscribe_rate" | "failure_rate",
    number | null
  >;
  top_errors: { error: string; count: number }[];
  top_links: { link: string; clicks: number; unique_clicks: number }[];
};

export type BroadcastTimeline = {
  interval: "minute" | "hour";
  points: { at: string; sent: number; opened: number; clicked: number }[];
  truncated: boolean;
};

export type BroadcastSummary = {
  days: number;
  broadcasts: { sent: number; sending: number; cancelled: number; drafts: number };
  emails: {
    sent: number; delivered: number; bounced: number; complained: number; opened: number; clicked: number;
    delivery_rate: number | null; bounce_rate: number | null; open_rate: number | null; click_rate: number | null;
  };
  audience: {
    subscribed: number;
    unsubscribed: number;
    unsubscribed_in_period: number;
    unsubscribed_by_source: Record<string, number>;
  };
  events_enabled: boolean;
};

const BC = "/broadcasts";

export const listBroadcasts = (q: { page?: number; page_size?: number; status?: string; search?: string }) =>
  get<Paginated<BroadcastListItem>>(`${BC}/`, q);
export const getBroadcast = (id: number | string) => get<Broadcast>(`${BC}/${id}/`);
export const createBroadcast = (body: BroadcastDraft & { subject: string }) => send<Broadcast>("POST", `${BC}/`, body);
export const updateBroadcast = (id: number | string, body: BroadcastDraft) => send<Broadcast>("PATCH", `${BC}/${id}/`, body);
export const deleteBroadcast = (id: number | string) => send<undefined>("DELETE", `${BC}/${id}/`);
export const previewBroadcastHtml = (body: { subject: string; preheader?: string; html: string }) =>
  send<BroadcastPreview>("POST", `${BC}/preview/`, body);
export const previewBroadcast = (id: number | string) => get<BroadcastPreview>(`${BC}/${id}/preview/`);
export const sendBroadcastTest = (id: number | string, emails?: string[]) =>
  send<TestSendResults>(
    "POST",
    `${BC}/${id}/test/`,
    emails && emails.length ? { emails } : {},
  );
/** Test recipients: 1 to 5 addresses. Each result says whether that address was sent to. */
export type TestSendResults = { results: { email: string; sent: boolean; error?: string }[] };

/**
 * POST /misc/send-broadcast-mails (§4.13): a plain-text email to every customer.
 * With `test_emails` it goes only to those addresses (an empty list means your own);
 * without, it starts a real broadcast and answers 202 with its id.
 */
export const QUICK_BROADCAST_PATH = "/misc/send-broadcast-mails";
export async function sendQuickBroadcastTest(body: { subject: string; message: string; test_emails: string[] }) {
  return (await apiRequest<Envelope<TestSendResults>>(QUICK_BROADCAST_PATH, { method: "POST", body, root: true })).body;
}
export async function sendQuickBroadcast(body: { subject: string; message: string }) {
  return (await apiRequest<Envelope<{ broadcast_id: number; status: string }>>(QUICK_BROADCAST_PATH, { method: "POST", body, root: true })).body;
}

export const sendBroadcast = (id: number | string, confirm_subject: string) =>
  send<Broadcast>("POST", `${BC}/${id}/send/`, { confirm_subject });
export const cancelBroadcast = (id: number | string) => send<Broadcast>("POST", `${BC}/${id}/cancel/`);
export const retryFailedBroadcast = (id: number | string) => send<{ retried: number }>("POST", `${BC}/${id}/retry-failed/`);
export const listBroadcastRecipients = (
  id: number | string,
  q: { page?: number; page_size?: number; status?: string; delivery?: string; search?: string },
) => get<Paginated<BroadcastRecipient>>(`${BC}/${id}/recipients/`, q);
export const getBroadcastStats = (id: number | string) => get<BroadcastStats>(`${BC}/${id}/stats/`);
export const getBroadcastTimeline = (id: number | string, interval?: "minute" | "hour") =>
  get<BroadcastTimeline>(`${BC}/${id}/timeline/`, { interval });
export const getBroadcastSummary = (days = 30) => get<BroadcastSummary>(`${BC}/summary/`, { days });

export type UploadedImage = { url: string; width: number; height: number; size: number };

export async function uploadBroadcastImage(file: File | Blob) {
  const form = new FormData();
  form.append("image", file);
  const res = await apiUpload<Envelope<UploadedImage>>(`${BC}/images/`, form);
  return res.body.data;
}

// ─── Audit logs (§14) ───────────────────────────────────────────────────────

export type LogEntry = {
  id: number;
  timestamp: string;
  user: { id: number; email: string; name: string } | null;
  action: string;
  model: string | null;
  object_id: number | string | null;
  data: Record<string, unknown> | null;
};

export type LogFilters = {
  page?: number;
  page_size?: number;
  user?: string;
  user_email?: string;
  action?: string;
  model?: string;
  object_id?: string;
  source?: string;
  succeeded?: string;
  date_from?: string;
  date_to?: string;
  search?: string;
};

export const LOGS_PATH = "/logs/";
export const listLogs = (q: LogFilters) => get<Paginated<LogEntry>>(LOGS_PATH, q);
export const getLog = (id: number | string) => get<LogEntry>(`${LOGS_PATH}${id}/`);
export const listLogActions = () => get<string[]>(`${LOGS_PATH}actions/`);

// ─── Cashback Hub (§20) ─────────────────────────────────────────────────────

export const CASHBACK_ENTRY_TYPES = ["earn", "spend", "refund", "earn_reversal"] as const;
export type CashbackEntryType = (typeof CASHBACK_ENTRY_TYPES)[number];

export type CashbackTotals = {
  earned: Money;
  earned_count: number;
  spent: Money;
  spent_count: number;
  refunded: Money;
  reversed: Money;
  unrecovered: Money;
  net_awarded: Money;
  customers: number;
};

export type CashbackSummary = {
  period: Period;
  totals: CashbackTotals;
  by_transaction_type: (CashbackTotals & { transaction_type: string })[];
  outstanding_balance: Money;
  customers_with_balance: number;
  rates: Record<string, number>;
  awarding: string[];
};

export type CashbackEntry = {
  id: number;
  created_at: string;
  user: { id: number; email: string; name: string } | null;
  entry_type: CashbackEntryType;
  transaction_type: string;
  source_transaction_id: string;
  amount: Money;
  percentage: number | null;
  calculation_base: Money | null;
  balance_before: Money;
  balance_after: Money;
  unrecovered_amount: Money;
  source: {
    type: string;
    status: string;
    amount: Money;
    bill_type?: string;
    biller?: string;
    account_number?: string;
    created_at: string;
  } | null;
};

export type CashbackCustomer = {
  user_id: number;
  user_email: string;
  user_name: string;
  balance: Money;
  earned: Money;
  earned_count: number;
  spent: Money;
  refunded: Money;
  reversed: Money;
  unrecovered: Money;
};

export type CashbackEntryFilters = DateRange & {
  page?: number;
  page_size?: number;
  entry_type?: string;
  transaction_type?: string;
  user?: string | number;
  user_email?: string;
  reference?: string;
};

export type CashbackCustomerFilters = DateRange & {
  page?: number;
  page_size?: number;
  user_email?: string;
  has_balance?: string;
  active?: string;
};

const CB = "/cashback";
export const CASHBACK_ENTRIES_PATH = `${CB}/entries/`;
export const CASHBACK_CUSTOMERS_PATH = `${CB}/customers/`;
export const getCashbackSummary = (q: DateRange) => get<CashbackSummary>(`${CB}/summary/`, q);
export const listCashbackEntries = (q: CashbackEntryFilters) => get<Paginated<CashbackEntry>>(CASHBACK_ENTRIES_PATH, q);
export const listCashbackCustomers = (q: CashbackCustomerFilters) => get<Paginated<CashbackCustomer>>(CASHBACK_CUSTOMERS_PATH, q);

// ─── Bulk Transfer Hub (§21) ────────────────────────────────────────────────

export const BULK_RUN_STATUSES = ["processing", "completed", "partially_completed", "failed"] as const;
export const BULK_TRIGGERS = ["manual", "scheduled"] as const;

export type BulkSummary = {
  period: Period;
  runs: {
    runs: number;
    customers: number;
    recipients: number;
    amount_total: Money;
    fee_total: Money;
    vat_total: Money;
    stamp_duty_total: Money;
    grand_total: Money;
  };
  runs_by_status: Partial<Record<(typeof BULK_RUN_STATUSES)[number], number>>;
  runs_by_trigger: Partial<Record<(typeof BULK_TRIGGERS)[number], number>>;
  items: { completed: number; pending: number; failed: number; amount_completed: Money };
  /** Counts as things are now, whatever the dates. */
  groups: { total: number; with_active_schedule: number; owners: number };
  schedules?: { active: number; one_time: number; recurring: number; due_next_24h: number };
};

export type BulkRun = {
  id: number;
  created_at: string;
  completed_at: string | null;
  status: (typeof BULK_RUN_STATUSES)[number];
  trigger: (typeof BULK_TRIGGERS)[number];
  /** The scheduled payment that made this run; null for manual runs. */
  schedule_id?: number | null;
  scheduled_for: string | null;
  failure_reason: string;
  user_id: number;
  user_email: string;
  user_name: string;
  group_id: number | null;
  group_name: string | null;
  member_count: number;
  amount_total: Money;
  fee_total: Money;
  vat_total: Money;
  stamp_duty_total: Money;
  grand_total: Money;
  items_completed: number;
  items_pending: number;
  items_failed: number;
  amount_completed: Money;
  amount_failed: Money;
};

export type BulkRunItem = {
  id: number;
  alias: string;
  account_name: string;
  account_number: string;
  bank_name: string;
  bank_code: string;
  amount: Money;
  fee: Money;
  vat: Money;
  stamp_duty: Money;
  total: Money;
  status: string;
  transaction_id: string | null;
  provider_reference: string | null;
  provider_fee: Money | null;
};

export type BulkGroup = {
  id: number;
  name: string;
  created_at: string;
  user_id: number;
  user_email: string;
  user_name: string;
  active_members: number;
  /** How many of the group's scheduled payments are active (a group can have several). */
  active_schedules: number;
  /** The soonest payment among the group's active schedules. */
  next_run_at: string | null;
  run_count: number;
  last_run_at: string | null;
};

export const BULK_SCHEDULE_STATUSES = ["active", "completed", "cancelled"] as const;
export const BULK_SCHEDULE_TYPES = ["one_time", "recurring"] as const;

/** A scheduled payment (§21.6): some of a group's members, each with an amount, paid once or repeatedly. */
export type BulkSchedule = {
  id: number;
  created_at: string;
  status: (typeof BULK_SCHEDULE_STATUSES)[number];
  schedule_type: (typeof BULK_SCHEDULE_TYPES)[number];
  /** Empty for one-time payments. */
  frequency: "daily" | "weekly" | "monthly" | "" | null;
  start_at: string;
  end_type: "until_cancelled" | "on_date" | "after_count" | "" | null;
  end_date: string | null;
  max_occurrences: number | null;
  occurrences_run: number;
  next_run_at: string | null;
  cancelled_at: string | null;
  narration: string;
  user_id: number;
  user_email: string;
  user_name: string;
  group_id: number;
  group_name: string;
  /** Active recipients only. */
  recipient_count: number;
  /** Each payment, before charges, active recipients only. */
  amount_total: Money;
  /** null until the first payment comes due. */
  last_run_id: number | null;
  last_run_status: string | null;
  last_run_failure_reason: string | null;
};

export type BulkScheduleRecipient = {
  member_id: number;
  amount: Money;
  alias: string;
  account_name: string;
  account_number: string;
  bank_name: string;
  is_active: boolean;
};

export type BulkScheduleWithRecipients = BulkSchedule & { recipients: BulkScheduleRecipient[] };
/** §21.7: the schedule, its recipients and its 50 latest runs. */
export type BulkScheduleDetail = BulkScheduleWithRecipients & { runs: BulkRun[] };

/** Members have no amount: amounts belong to each scheduled payment. */
export type BulkGroupMember = {
  id: number;
  alias: string;
  account_name: string;
  account_number: string;
  bank_name: string;
  bank_code: string;
  is_active: boolean;
  verified_at: string | null;
  created_at: string;
};

export type BulkGroupDetail = BulkGroup & {
  narration: string;
  members: BulkGroupMember[];
  /** Every scheduled payment of the group, active first. */
  schedules: BulkScheduleWithRecipients[];
  recent_runs: BulkRun[];
};

export type BulkRunFilters = DateRange & {
  page?: number;
  page_size?: number;
  status?: string;
  trigger?: string;
  user?: string | number;
  user_email?: string;
  group?: string | number;
  schedule?: string | number;
};

export type BulkScheduleFilters = {
  page?: number;
  page_size?: number;
  status?: string;
  type?: string;
  user?: string | number;
  user_email?: string;
  group?: string | number;
};

export type BulkGroupFilters = {
  page?: number;
  page_size?: number;
  user?: string | number;
  user_email?: string;
  scheduled?: string;
  search?: string;
};

const BT = "/bulk-transfers";
export const BULK_RUNS_PATH = `${BT}/runs/`;
export const BULK_GROUPS_PATH = `${BT}/groups/`;
export const BULK_SCHEDULES_PATH = `${BT}/schedules/`;
export const getBulkSummary = (q: DateRange) => get<BulkSummary>(`${BT}/summary/`, q);
export const listBulkRuns = (q: BulkRunFilters) => get<Paginated<BulkRun>>(BULK_RUNS_PATH, q);
export const getBulkRun = (id: number | string) => get<BulkRun & { items: BulkRunItem[] }>(`${BULK_RUNS_PATH}${id}/`);
export const listBulkGroups = (q: BulkGroupFilters) => get<Paginated<BulkGroup>>(BULK_GROUPS_PATH, q);
export const getBulkGroup = (id: number | string) => get<BulkGroupDetail>(`${BULK_GROUPS_PATH}${id}/`);
export const listBulkSchedules = (q: BulkScheduleFilters) => get<Paginated<BulkSchedule>>(BULK_SCHEDULES_PATH, q);
export const getBulkSchedule = (id: number | string) => get<BulkScheduleDetail>(`${BULK_SCHEDULES_PATH}${id}/`);

// ─── Account migration (account_migration_api_contract.md) ─────────────────

export const MIGRATION_STEPS = [
  "preflight", "lock", "snapshot", "balance_check", "virtual_account", "move_funds", "suspend_wallet", "verify_empty", "finalize", "notify",
] as const;
export type MigrationStep = (typeof MIGRATION_STEPS)[number];
export const MIGRATION_STATUSES = ["pending", "in_progress", "completed", "needs_review", "failed", "rolled_back"] as const;
export type MigrationStatus = (typeof MIGRATION_STATUSES)[number];
export const MIGRATION_APPS = ["v2", "v1", "dormant"] as const;
export type MigrationApp = (typeof MIGRATION_APPS)[number];
export const MIGRATION_STATES = ["not_migrated", "migrated", "migrated_unverified", ...MIGRATION_STATUSES.filter((s) => s !== "completed")] as const;
export const RUN_SCOPES = ["v2_active", "v1_only", "dormant", "all", "user_ids"] as const;
export type RunScope = (typeof RUN_SCOPES)[number];
export const MIGRATION_RUN_STATUSES = ["running", "paused", "completed", "cancelled"] as const;

export type MigrationSettings = { enabled: boolean; on_login: boolean; balance_tolerance: string; active_days: number };

export type MigrationMove = Record<string, unknown> & {
  id?: number;
  amount?: string;
  reference?: string;
  provider_reference?: string;
  status?: string;
  created_at?: string;
};
export type MigrationLogEntry = Record<string, unknown> & {
  step?: string;
  result?: string;
  status?: string;
  message?: string;
  detail?: string;
  at?: string;
  time?: string;
  created_at?: string;
};

export type Migration = {
  status: MigrationStatus;
  step: MigrationStep | "" | null;
  trigger: string;
  run_id: number | null;
  legacy_account_number: string;
  virtual_account_number: string;
  had_virtual_account: boolean;
  wallet_balance_before: string | null;
  ledger_balance_before: string | null;
  moved_amount: string | null;
  wallet_suspended: boolean;
  attempts: number;
  last_error: string;
  started_at: string | null;
  completed_at: string | null;
  notified_at: string | null;
  updated_at: string | null;
  // Detail only
  moves?: MigrationMove[];
  log?: MigrationLogEntry[];
  legacy_account_name?: string;
  legacy_bank_name?: string;
  previous_account_type?: string;
  review_note?: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  initiated_by?: string | null;
};

export type MigrationCustomer = {
  user_id: number;
  name: string;
  email: string;
  phone_number: string;
  app: MigrationApp;
  account_type: string;
  account_number: string;
  bank_name: string;
  wallet_status: string;
  outbound_locked: boolean;
  lock_reason: string | null;
  migrated: boolean;
  date_migrated: string | null;
  /** The 9PSB wallet number: the current number if not migrated yet, null if they only ever had a virtual account. */
  legacy_account_number?: string | null;
  migration: Migration | null;
};
export type MigrationCustomerDetail = MigrationCustomer & { ledger_balance?: string };

export const MIGRATED_HOW = ["migration", "old_endpoint", "new_account"] as const;
export type MigratedHow = (typeof MIGRATED_HOW)[number];

/** A customer on the virtual account, with their old wallet number (GET /migrated/). */
export type MigratedCustomer = {
  user_id: number;
  name: string;
  email: string;
  phone_number: string;
  account_number: string;
  account_name: string;
  bank_name: string;
  legacy_account_number: string | null;
  date_migrated: string | null;
  how: MigratedHow;
  trigger: string | null;
  moved_amount: string | null;
  legacy_wallet_suspended: boolean | null;
  notified_at: string | null;
};
export type MigratedFilters = { page?: number; page_size?: number; how?: string; search?: string; from?: string; to?: string };

export type MigrationRun = {
  id: number;
  status: (typeof MIGRATION_RUN_STATUSES)[number];
  scope: RunScope;
  per_minute: number;
  total: number;
  processed: number;
  remaining: number;
  completed: number;
  failed: number;
  needs_review: number;
  skipped: number;
  moved_total: string;
  progress_percent: number;
  pause_reason: string;
  created_by: string;
  started_at: string | null;
  finished_at: string | null;
  last_tick_at: string | null;
};

export type MigrationSummary = {
  settings: MigrationSettings;
  accounts: number;
  migrated: number;
  migrated_by_how?: Record<MigratedHow, number>;
  not_migrated: number;
  not_migrated_by_app: Record<MigrationApp, number>;
  migrated_unverified: number;
  by_status: Record<MigrationStatus, number>;
  moved_total: string;
  open_run: MigrationRun | null;
};

export type WalletCheck = { legacy_account_number: string; wallet_balance: string | null; ledger_balance: string | null; error: string | null };

export type DryRun = {
  can_migrate: boolean;
  account_number: string;
  legacy_account_number: string;
  had_virtual_account: boolean;
  will_create_virtual_account: boolean;
  ledger_balance: string;
  wallet_balance: string;
  difference: string;
  balance_matches: boolean;
  will_notify: boolean;
  switch_enabled: boolean;
  blockers: string[];
};

export type RunBody = { scope: RunScope; user_ids?: number[]; limit?: number; per_minute?: number };
export type RunPreview = {
  scope: RunScope;
  total: number;
  per_minute: number;
  estimated_minutes: number;
  confirm_text: string;
  sample: { id: number; email: string; first_name: string; last_name: string }[];
  switch_enabled: boolean;
  open_run: MigrationRun | null;
};

export type MigrationListFilters = { page?: number; page_size?: number; state?: string; app?: string; search?: string; run?: string | number };
export type ResolveAction = "retry" | "mark_completed" | "release";

const AM = "/account-migrations";
export const getMigrationSummary = () => get<MigrationSummary>(`${AM}/summary/`);
export const listMigrationCustomers = (q: MigrationListFilters) => get<Paginated<MigrationCustomer>>(`${AM}/`, q);
export const downloadMigrationCustomersCsv = (q: MigrationListFilters) =>
  downloadFile(`${AM}/${toQuery({ ...q, page: undefined, page_size: undefined, format: "csv" })}`, `account-migrations-${new Date().toISOString().slice(0, 10)}.csv`);
export const listMigratedCustomers = (q: MigratedFilters) => get<Paginated<MigratedCustomer>>(`${AM}/migrated/`, q);
export const downloadMigratedCsv = (q: MigratedFilters) =>
  downloadFile(`${AM}/migrated/${toQuery({ ...q, page: undefined, page_size: undefined, format: "csv" })}`, `migrated-customers-${new Date().toISOString().slice(0, 10)}.csv`);
export const getMigrationCustomer = (userId: number | string) => get<MigrationCustomerDetail>(`${AM}/${userId}/`);
export const checkMigrationWallet = (userId: number | string) => get<WalletCheck>(`${AM}/${userId}/wallet/`);
export const dryRunMigration = (userId: number | string) =>
  send<DryRun>("POST", `${AM}/${userId}/migrate/`, { dry_run: true }).then((r) => r.data);
export const runMigration = (userId: number | string, confirm: string, stop_after?: MigrationStep) =>
  send<MigrationCustomerDetail>("POST", `${AM}/${userId}/migrate/`, stop_after ? { confirm, stop_after } : { confirm });
export const resolveMigration = (userId: number | string, action: ResolveAction, note: string) =>
  send<MigrationCustomerDetail>("POST", `${AM}/${userId}/resolve/`, note ? { action, note } : { action });
export const sweepMigration = (userId: number | string) =>
  send<{ moved_amount?: string; amount?: string; migration: Migration }>("POST", `${AM}/${userId}/sweep/`);
export const rollbackMigration = (userId: number | string, note: string) =>
  send<MigrationCustomerDetail>("POST", `${AM}/${userId}/rollback/`, { confirm: "ROLLBACK", note });

export const getMigrationSettings = () => get<MigrationSettings>(`${AM}/settings/`);
export const updateMigrationSettings = (body: Partial<Pick<MigrationSettings, "enabled" | "on_login">>) =>
  send<MigrationSettings>("PATCH", `${AM}/settings/`, body).then((r) => r.data);
export const sendUpgradeNotices = (body: { channels: ("email" | "push")[]; limit?: number; dry_run?: boolean }) =>
  send<{ customers: number; channels: string[] }>("POST", `${AM}/upgrade-notices/`, body);

export const previewMigrationRun = (body: RunBody) => send<RunPreview>("POST", `${AM}/runs/preview/`, body).then((r) => r.data);
export const startMigrationRun = (body: RunBody & { confirm: string }) => send<MigrationRun>("POST", `${AM}/runs/`, body);
export const listMigrationRuns = (q: { page?: number; page_size?: number; status?: string }) => get<Paginated<MigrationRun>>(`${AM}/runs/`, q);
export const getMigrationRun = (id: number | string) => get<MigrationRun>(`${AM}/runs/${id}/`);
export const migrationRunAction = (id: number | string, action: "pause" | "resume" | "cancel" | "retry-failed") =>
  send<MigrationRun>("POST", `${AM}/runs/${id}/${action}/`);
export const listMigrationRunCustomers = (id: number | string, q: { page?: number; page_size?: number; status?: string }) =>
  get<Paginated<MigrationCustomer>>(`${AM}/runs/${id}/customers/`, q);
