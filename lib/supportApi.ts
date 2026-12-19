/**
 * Staff endpoints that replace the Django admin (staff_admin_parity_api_contract.md):
 * contact messages, FAQs, web announcements, email templates, customer support and record fixes.
 * Card actions from the same contract live in lib/cardsApi.ts.
 */
import { apiClient } from "@/lib/api";
import { toQuery } from "@/lib/format";
import type { Envelope, Paginated } from "@/lib/staffApi";

type Query = Record<string, string | number | boolean | undefined | null>;

const get = async <T>(path: string, q?: Query) => ((await apiClient(`${path}${toQuery(q ?? {})}`, { method: "GET" })) as Envelope<T>).data;
const send = async <T>(method: string, path: string, body?: unknown) => (await apiClient(path, { method, body })) as Envelope<T>;
const seg = (id: string | number) => encodeURIComponent(String(id));

/** Writes that change customer records need one of these (the audit log keeps it). */
export const REASON_MAX = 500;

// ─── 1. Contact messages ────────────────────────────────────────────────────

export const CONTACT_STATUSES = ["new", "pending", "contacted", "resolved"] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

export type ContactMessage = {
  id: number;
  name?: string | null;
  full_name?: string | null;
  email: string | null;
  phone_number?: string | null;
  subject?: string | null;
  message: string;
  is_pending: boolean;
  is_contacted: boolean;
  issue_resolved: boolean;
  staff_comments: string | null;
  status: ContactStatus;
  created_at?: string | null;
  date_created?: string | null;
  updated_at?: string | null;
};

export type ContactFlags = Partial<Pick<ContactMessage, "is_pending" | "is_contacted" | "issue_resolved" | "staff_comments">>;

/** The order the server works the status out in (§1). */
export function contactStatus(m: Pick<ContactMessage, "is_pending" | "is_contacted" | "issue_resolved">): ContactStatus {
  if (m.issue_resolved) return "resolved";
  if (m.is_contacted) return "contacted";
  if (m.is_pending) return "pending";
  return "new";
}

export type ContactFilters = { search?: string; status?: string; start_date?: string; end_date?: string; page?: number; page_size?: number };
const CONTACTS = "/contact-messages/";
export const listContactMessages = (q: ContactFilters) => get<Paginated<ContactMessage>>(CONTACTS, q);
export const getContactMessage = (id: number | string) => get<ContactMessage>(`${CONTACTS}${seg(id)}/`);
export const updateContactMessage = (id: number | string, body: ContactFlags) => send<ContactMessage>("PATCH", `${CONTACTS}${seg(id)}/`, body);
export const deleteContactMessage = (id: number | string) => send<null>("DELETE", `${CONTACTS}${seg(id)}/`);

// ─── 2. FAQs ────────────────────────────────────────────────────────────────

export type Faq = { id: number; question: string; answers: string | string[]; created_at?: string | null; updated_at?: string | null };
export type FaqInput = { question: string; answers: string | string[] };

/** Answers come as one text or a list; show them as a list either way. */
export const faqAnswers = (a: Faq["answers"] | null | undefined): string[] =>
  (Array.isArray(a) ? a : a ? [a] : []).map((s) => String(s).trim()).filter(Boolean);

const FAQS = "/faqs/";
export const listFaqs = (q: { search?: string; page?: number; page_size?: number }) => get<Paginated<Faq>>(FAQS, q);
export const createFaq = (body: FaqInput) => send<Faq>("POST", FAQS, body);
export const updateFaq = (id: number, body: Partial<FaqInput>) => send<Faq>("PATCH", `${FAQS}${seg(id)}/`, body);
export const deleteFaq = (id: number) => send<null>("DELETE", `${FAQS}${seg(id)}/`);

// ─── 3. Web announcements ───────────────────────────────────────────────────

export type Announcement = {
  id: number;
  title: string;
  announcement: string;
  is_published: boolean;
  expiration_date: string | null;
  is_live: boolean;
  date_created: string | null;
};
export type AnnouncementInput = Pick<Announcement, "title" | "announcement" | "is_published" | "expiration_date">;

const ANN = "/announcements/";
export const listAnnouncements = (q: { search?: string; is_live?: string; page?: number; page_size?: number }) => get<Paginated<Announcement>>(ANN, q);
export const createAnnouncement = (body: AnnouncementInput) => send<Announcement>("POST", ANN, body);
export const updateAnnouncement = (id: number, body: Partial<AnnouncementInput>) => send<Announcement>("PATCH", `${ANN}${seg(id)}/`, body);
export const deleteAnnouncement = (id: number) => send<null>("DELETE", `${ANN}${seg(id)}/`);

// ─── 4. Email templates ─────────────────────────────────────────────────────

export type EmailTemplate = { id: number; name: string; body: string; created_at?: string | null; updated_at?: string | null };
export type EmailTemplateInput = Pick<EmailTemplate, "name" | "body">;

const TPL = "/email-templates/";
export const listEmailTemplates = (q: { search?: string; page?: number; page_size?: number }) => get<Paginated<EmailTemplate>>(TPL, q);
export const createEmailTemplate = (body: EmailTemplateInput) => send<EmailTemplate>("POST", TPL, body);
export const updateEmailTemplate = (id: number, body: Partial<EmailTemplateInput>) => send<EmailTemplate>("PATCH", `${TPL}${seg(id)}/`, body);
export const deleteEmailTemplate = (id: number) => send<null>("DELETE", `${TPL}${seg(id)}/`);

// ─── 6. Customer support ────────────────────────────────────────────────────

/** Fields shared by sign-in and transaction location rows. */
export type DeviceContext = {
  ip_address?: string | null;
  device?: string | null;
  os?: string | null;
  browser?: string | null;
  app_version?: string | null;
  country?: string | null;
  city?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  isp?: string | null;
  is_proxy?: boolean | null;
  is_new_device?: boolean | null;
  is_new_country?: boolean | null;
  is_new_ip?: boolean | null;
  impossible_travel?: boolean | null;
  risk_score?: number | null;
  risk_flags?: string[] | Record<string, unknown> | null;
};

export const LOGIN_STATUSES = ["SUCCESS", "FAILED", "BLOCKED"] as const;

export type LoginActivity = DeviceContext & {
  id: number;
  status?: string | null;
  channel?: string | null;
  failure_reason?: string | null;
  created_at?: string | null;
  timestamp?: string | null;
};

export type TransactionLocation = DeviceContext & {
  id: number;
  transaction_id?: string | null;
  gps_ip_mismatch?: boolean | null;
  mismatch?: boolean | null;
  created_at?: string | null;
};

export type CustomerSession = {
  id: number;
  is_live?: boolean | null;
  is_active?: boolean | null;
  device?: string | null;
  ip_address?: string | null;
  created_at?: string | null;
  last_used_at?: string | null;
  expires_at?: string | null;
  [key: string]: unknown;
};

export const OTP_STATES = ["active", "used", "expired"] as const;
export type CustomerOtp = { id: number; type?: string | null; state: string; created_at?: string | null; expires_at?: string | null; [key: string]: unknown };

export type CustomerProfileInput = {
  first_name?: string;
  last_name?: string;
  email?: string;
  phone_number?: string;
  clear_device?: boolean;
  reason: string;
};

const CUST = (userId: number | string) => `/customers/${seg(userId)}/`;
type PageQ = { page?: number; page_size?: number };

export const listCustomerLogins = (userId: number | string, q: PageQ & { status?: string; channel?: string; min_risk?: string | number; flagged?: string }) =>
  get<Paginated<LoginActivity>>(`${CUST(userId)}logins/`, q);
export const getCustomerLocation = (userId: number | string) => get<(DeviceContext & Record<string, unknown>) | null>(`${CUST(userId)}location/`);
export const listTransactionLocations = (userId: number | string, q: PageQ & { transaction_id?: string; mismatch?: string; min_risk?: string | number }) =>
  get<Paginated<TransactionLocation>>(`${CUST(userId)}transaction-locations/`, q);
export const listCustomerSessions = (userId: number | string, q: PageQ & { live?: string }) => get<Paginated<CustomerSession>>(`${CUST(userId)}sessions/`, q);
export const listCustomerOtps = (userId: number | string, q: PageQ & { type?: string }) => get<Paginated<CustomerOtp>>(`${CUST(userId)}otps/`, q);

export const updateCustomerProfile = (userId: number | string, body: CustomerProfileInput) => send<Record<string, unknown>>("PATCH", `${CUST(userId)}profile/`, body);
export const setOutboundLock = (userId: number | string, locked: boolean, reason: string) =>
  send<Record<string, unknown>>("POST", `${CUST(userId)}outbound-lock/`, { locked, reason });
export const revokeCustomerSessions = (userId: number | string, target: { session_id: number } | { all: true }, reason: string) =>
  send<Record<string, unknown>>("POST", `${CUST(userId)}sessions/revoke/`, { ...target, reason });

/** Turns a Nigerian number into the stored `234…` form, the same way the server does (§6). */
export function normalisePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("234")) return digits;
  if (digits.startsWith("0")) return `234${digits.slice(1)}`;
  return digits;
}

// ─── 7. Record fixes ────────────────────────────────────────────────────────

export const DISBURSEMENT_STATUSES = ["processing", "pending", "failed", "cancelled", "refunded", "completed", "reversed"] as const;
export type DisbursementStatus = (typeof DISBURSEMENT_STATUSES)[number];

/** Only the owner or the superadmin may change a transfer that is already in one of these. */
export const LOCKED_DISBURSEMENT_STATUSES: readonly string[] = ["refunded", "reversed"];

export type TransferCharge = { charge_type: string; transaction_id: string; amount: number | string; narration: string | null; created_at: string | null };

const DISB = (id: string) => `/disbursements/${seg(id)}/`;
export const setDisbursementStatus = (transactionId: string, status: DisbursementStatus, reason: string) =>
  send<{ note?: string; status?: string } & Record<string, unknown>>("POST", `${DISB(transactionId)}status/`, { status, reason });
export const getTransferCharges = (transactionId: string) => get<{ status: string; charges: TransferCharge[] }>(`${DISB(transactionId)}charges/`);

export type BankEdit = { name?: string; image_url?: string; reason: string };
export const updateBank = (id: number, body: BankEdit) => send<Record<string, unknown>>("PATCH", `/banks/${seg(id)}/`, body);

export const setBillerType = (id: number, biller_type: string, reason: string) =>
  send<Record<string, unknown>>("PATCH", `/finance-audit/bills/catalogue/${seg(id)}/`, { biller_type, reason });
