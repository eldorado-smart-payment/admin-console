/**
 * Customers' payment links and invoices, staff side (payment_link_invoice_staff_api_contract.md):
 * /staff/payment-links/ and /staff/invoices/. Every write needs a reason; delete is a soft delete.
 */
import { apiClient } from "@/lib/api";
import { toQuery } from "@/lib/format";
import type { Envelope, Paginated } from "@/lib/staffApi";

type Query = Record<string, string | number | boolean | undefined | null>;

// ─── Objects ────────────────────────────────────────────────────────────────

export type Owner = { id: number; email: string | null; username: string | null; name: string | null; phone_number: string | null };

export type PaymentLink = {
  id: number;
  payment_link_id: string;
  reference_id: string | null;
  owner: Owner | null;
  description: string | null;
  /** null for an open-amount link. */
  amount: string | null;
  currency: string | null;
  payment_method: string | null;
  link: string | null;
  qr_code_url: string | null;
  status: string | null;
  is_active: boolean;
  is_completed: boolean;
  is_deleted: boolean;
  view_count: number;
  last_viewed_at: string | null;
  created_at: string;
};

export type InvoicePayment = {
  id: number;
  transaction_id: string | null;
  amount: number | string | null;
  payer: string | null;
  payment_gateway: string | null;
  status: string | null;
  is_success: boolean;
  is_accepted: boolean;
  is_rejected: boolean;
  created_at: string | null;
};

export const INVOICE_TYPES = ["PRODUCT", "SERVICE"] as const;

export type Invoice = {
  id: number;
  invoice_id: string;
  owner: Owner | null;
  recipient_user_id: number | null;
  invoice_type: string | null;
  currency: string | null;
  amount: number | string | null;
  email: string | null;
  receiver_name: string | null;
  receiver_phone_number: string | null;
  receiver_address: string | null;
  description: string | null;
  items: unknown;
  due_date: string | null;
  is_overdue: boolean;
  pay_link: string | null;
  status: string | null;
  is_paid: boolean;
  is_rejected: boolean;
  is_active: boolean;
  is_deleted: boolean;
  created_at: string;
  updated_at: string | null;
  /** Single-invoice view only; null until the payer opens the pay page. */
  payment?: InvoicePayment | null;
};

export type MetricsPeriod = { start_date: string | null; end_date: string | null };

export type LinkMetrics = {
  period: MetricsPeriod;
  counts: { total: number; active: number; inactive: number; completed: number; fixed_amount: number; open_amount: number; deleted: number };
  fixed_amounts: { total: number; active_total: number; average: number; highest: number };
  views: { total: number; links_viewed: number; links_never_viewed: number; average_per_link: number; last_viewed_at: string | null };
  top_viewed: { id: number; payment_link_id: string; description: string | null; amount: string | null; view_count: number; last_viewed_at: string | null; is_active: boolean }[];
  monthly: { month: string; created: number; views: number }[];
  customers: { using_feature: number; first_time_in_period: number | null };
  top_customers: { user_id: number; email: string | null; name: string | null; links: number }[];
};

export type InvoiceMetrics = {
  period: MetricsPeriod;
  counts: {
    total: number; paid: number; unpaid: number; overdue: number; due_soon: number; rejected: number;
    inactive_unpaid: number; opened_by_payer: number; not_opened: number; deleted: number;
  };
  amounts: { invoiced: number; paid: number; outstanding: number; overdue: number; due_soon: number; average: number; highest: number };
  rates: { collection_rate_by_count: number; collection_rate_by_amount: number; overdue_rate: number; open_rate: number };
  top_payers: { email: string; invoices: number; invoiced: number; paid: number; outstanding: number }[];
  monthly: { month: string; created: number; invoiced: number; paid: number }[];
  customers: { using_feature: number; first_time_in_period: number | null };
  top_customers: { user_id: number; email: string | null; name: string | null; invoices: number; amount: number }[];
};

export type BulkDeleteResult = { deleted: number; deleted_ids: number[]; skipped_ids: number[] };

/** `deleted` filter: "" (= false, the default) hides deleted records. */
export const DELETED_OPTIONS = [
  { value: "true", label: "Deleted only" },
  { value: "all", label: "Deleted and not" },
];

export const BULK_DELETE_MAX = 100;
export const REASON_MAX = 500;

// ─── Endpoints ──────────────────────────────────────────────────────────────

export type RecordAction = "deactivate" | "activate" | "restore" | "delete";

const get = async <T>(path: string, q?: Query) => ((await apiClient(`${path}${toQuery(q ?? {})}`, { method: "GET" })) as Envelope<T>).data;
const send = async <T>(method: string, path: string, body?: unknown) => (await apiClient(path, { method, body })) as Envelope<T>;

/** The same endpoints exist for both areas; only the base path and the object differ. */
function area<T, M, F extends Query>(base: string) {
  return {
    list: (q: F) => get<Paginated<T>>(base, q),
    get: (id: number | string) => get<T>(`${base}${encodeURIComponent(String(id))}/`),
    metrics: (q: { start_date?: string; end_date?: string; user?: string }) => get<M>(`${base}metrics/`, q),
    /** deactivate / activate / restore are POSTs; delete is a DELETE with the reason in both the query and body. */
    act: (id: number | string, action: RecordAction, reason: string) => {
      const path = `${base}${encodeURIComponent(String(id))}/`;
      return action === "delete"
        ? send<T>("DELETE", `${path}${toQuery({ reason })}`, { reason })
        : send<T>("POST", `${path}${action}/`, { reason });
    },
    bulkDelete: (ids: number[], reason: string) => send<BulkDeleteResult>("POST", `${base}bulk-delete/`, { ids, reason }),
  };
}

export type LinkFilters = {
  search?: string; user?: string; is_active?: string; is_completed?: string; deleted?: string; start_date?: string; end_date?: string; page?: number; page_size?: number;
};
export type InvoiceFilters = {
  search?: string; user?: string; is_paid?: string; is_rejected?: string; is_active?: string; overdue?: string; invoice_type?: string;
  deleted?: string; start_date?: string; end_date?: string; page?: number; page_size?: number;
};

export const paymentLinks = area<PaymentLink, LinkMetrics, LinkFilters>("/payment-links/");
export const invoices = area<Invoice, InvoiceMetrics, InvoiceFilters>("/invoices/");

// ─── Helpers ────────────────────────────────────────────────────────────────

type Switchable = { is_active: boolean; is_deleted: boolean };

/**
 * What staff can do to a record now, and why an action is unavailable.
 * The server has the last word; these match its refusals so buttons aren't offered in vain.
 */
export function recordActions(r: Switchable, blockReactivate: string | null): { action: RecordAction; disabled?: string }[] {
  if (r.is_deleted) return [{ action: "restore" }];
  return [r.is_active ? { action: "deactivate" } : { action: "activate", disabled: blockReactivate ?? undefined }, { action: "delete" }];
}

export const linkBlock = (l: Pick<PaymentLink, "is_completed">) => (l.is_completed ? "A completed payment link can't be reactivated." : null);
export const invoiceBlock = (i: Pick<Invoice, "is_paid" | "is_rejected">) =>
  i.is_paid ? "A paid invoice can't be reactivated." : i.is_rejected ? "A rejected invoice can't be reactivated." : null;

/** One word for a link's state, most important first. */
export function linkState(l: Pick<PaymentLink, "is_deleted" | "is_completed" | "is_active">): "deleted" | "completed" | "active" | "inactive" {
  if (l.is_deleted) return "deleted";
  if (l.is_completed) return "completed";
  return l.is_active ? "active" : "inactive";
}

export function invoiceState(i: Pick<Invoice, "is_deleted" | "is_paid" | "is_rejected" | "is_overdue" | "is_active">): "deleted" | "paid" | "rejected" | "overdue" | "inactive" | "unpaid" {
  if (i.is_deleted) return "deleted";
  if (i.is_paid) return "paid";
  if (i.is_rejected) return "rejected";
  if (!i.is_active) return "inactive";
  return i.is_overdue ? "overdue" : "unpaid";
}

/** The list pages' state chips as the contract's filters. */
export function linkStateQuery(s: string): Record<string, string> {
  if (s === "active") return { is_active: "true" };
  if (s === "inactive") return { is_active: "false" };
  if (s === "completed") return { is_completed: "true" };
  return {};
}
export function invoiceStateQuery(s: string): Record<string, string> {
  if (s === "unpaid") return { is_paid: "false", is_rejected: "false" };
  if (s === "overdue") return { overdue: "true" };
  if (s === "paid") return { is_paid: "true" };
  if (s === "rejected") return { is_rejected: "true" };
  if (s === "inactive") return { is_active: "false" };
  return {};
}
