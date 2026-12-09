export const API_BASE = `${process.env.NEXT_PUBLIC_API_BASE}/staff`;

type RequestOptions = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  /** Set to false to send no Authorization header (public endpoints such as set-password). */
  auth?: boolean;
  /** Set to true for an endpoint outside `/staff`, e.g. `/misc/...`. */
  root?: boolean;
};

/** An error response from the API. `status` is the HTTP status; `body` is the parsed JSON, if any. */
export class ApiError extends Error {
  status: number;
  body: { message?: string; errors?: unknown; [key: string]: unknown } | null;

  constructor(message: string, status: number, body: ApiError["body"]) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

/**
 * Validation errors come back with `message` set to the string form of a Django
 * field-error map, e.g. "{'email': [ErrorDetail(string='Already taken', code='unique')]}".
 * Pull out the readable parts; leave any other message unchanged.
 */
export function readableMessage(message: string): string {
  if (!message.includes("ErrorDetail(")) return message;
  const parts: string[] = [];
  const fieldRe = /'(\w+)':\s*\[([^\]]*)\]/g;
  let field: RegExpExecArray | null;
  while ((field = fieldRe.exec(message))) {
    const strings = [...field[2].matchAll(/string=(['"])(.*?)\1/g)].map((m) => m[2]);
    if (strings.length) {
      const name = field[1] === "non_field_errors" ? "" : `${field[1].replace(/_/g, " ")}: `;
      parts.push(`${name}${strings.join(" ")}`);
    }
  }
  if (parts.length) return parts.join("; ");
  const loose = [...message.matchAll(/string=(['"])(.*?)\1/g)].map((m) => m[2]);
  return loose.length ? loose.join("; ") : message;
}

export function authHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function parseBody(res: Response) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    if (!res.ok) return { message: `Request failed (${res.status})` };
    throw new ApiError(`Invalid JSON response: ${text.slice(0, 200)}`, res.status, null);
  }
}

function toApiError(res: Response, body: ApiError["body"]): ApiError {
  const raw = (body && (body.message || (body.error as string))) || `Request failed (${res.status})`;
  return new ApiError(readableMessage(String(raw)), res.status, body);
}

/** Like apiClient, but also returns the HTTP status (needed where 200, 201 and 202 mean different things). */
export async function apiRequest<T = unknown>(
  endpoint: string,
  options: RequestOptions = {},
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.auth === false ? {} : authHeaders()),
    ...options.headers,
  };

  const url = `${options.root ? process.env.NEXT_PUBLIC_API_BASE : API_BASE}${endpoint}`;
  const method = options.method || "POST";
  const body = options.body !== undefined ? JSON.stringify(options.body) : undefined;

  if (process.env.NODE_ENV === "development") {
    // Request bodies are deliberately not logged: they can contain passwords.
    console.debug("[API Request]", { method, url });
  }

  const res = await fetch(url, { method, headers, body });
  const data = await parseBody(res);

  if (process.env.NODE_ENV === "development") {
    console.debug("[API Response]", { method, url, status: res.status });
  }

  if (!res.ok) throw toApiError(res, data);
  return { status: res.status, body: data as T };
}

// Untyped on purpose: existing callers read fields straight off the response.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function apiClient(endpoint: string, options: RequestOptions = {}): Promise<any> {
  return (await apiRequest(endpoint, options)).body;
}

/** Multipart upload (no JSON Content-Type, so the browser sets the boundary). */
export async function apiUpload<T = unknown>(endpoint: string, form: FormData, method = "POST") {
  const res = await fetch(`${API_BASE}${endpoint}`, { method, headers: authHeaders(), body: form });
  const data = await parseBody(res);
  if (!res.ok) throw toApiError(res, data);
  return { status: res.status, body: data as T };
}

/**
 * Download an export (`export=csv|xlsx`). Uses the server's filename when it
 * sends one, otherwise `<name>-<YYYY-MM-DD>.<ext>` as the contract describes.
 */
export async function downloadExport(endpoint: string, format: "csv" | "xlsx", fallbackName: string) {
  const sep = endpoint.includes("?") ? "&" : "?";
  return downloadFile(`${endpoint}${sep}export=${format}`, `${fallbackName}-${new Date().toISOString().slice(0, 10)}.${format}`);
}

/** Download a staff endpoint that answers with a file, saving it under the server's filename (or `fallbackName`). */
export async function downloadFile(endpoint: string, fallbackName: string) {
  const res = await fetch(`${API_BASE}${endpoint}`, { headers: authHeaders() });
  if (!res.ok) throw toApiError(res, await parseBody(res));

  const disposition = res.headers.get("Content-Disposition") || "";
  const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  const filename = match ? decodeURIComponent(match[1]) : fallbackName;

  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export async function logoutAPI(refresh_token: string) {
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE}/auth/users/logout/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token }),
  });
  if (!res.ok) {
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = {}; }
    throw new Error(data.message || data.error || "Logout failed");
  }
  return res.json();
}

export async function loginAPI(email: string, password: string) {
  return apiClient("/users/login/", { body: { email, password } });
}

export async function verifyOTPAPI(otp: string) {
  return apiClient("/users/verify-login-otp/", { body: { otp_code: otp } });
}

export async function refreshTokenAPI(refresh_token: string) {
  return apiClient("/users/token/refresh", { body: { refresh_token } });
}

export async function resendOTPAPI(email: string) {
  return apiClient("/users/resend-login-otp/", { body: { email } });
}

export type KycFilterParams = {
  page?: number;
  search?: string;
  updated_at?: string;
  meta_address_status?: string;
  meta_bill_status?: string;
  status?: string;
  tier_1_verified?: string;
  tier_2_verified?: string;
  tier_3_verified?: string;
};

export async function fetchKycSubmissions(params?: KycFilterParams) {
  const searchParams = new URLSearchParams();
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== "") {
        searchParams.append(key, String(value));
      }
    });
  }
  const query = searchParams.toString();
  return apiClient(`/user-kyc-management/${query ? `?${query}` : ""}`, { method: "GET" });
}

export async function fetchKycSubmissionDetail(id: string | number) {
  return apiClient(`/user-kyc-management/${id}/`, { method: "GET" });
}

export async function submitToNinepsbTier2(id: string | number) {
  return apiClient(`/user-kyc-management/${id}/submit-to-ninepsb-tier2/`, { method: "POST" });
}

export async function submitToNinepsbTier3(id: string | number) {
  return apiClient(`/user-kyc-management/${id}/submit-to-ninepsb-tier3/`, { method: "POST" });
}

export async function sendKycEmail(id: string | number, subject: string, body: string) {
  return apiClient(`/user-kyc-management/${id}/send-email/`, { body: { subject, body } });
}

export async function fetchProofOfAddress(id: string | number) {
  return apiClient(`/user-kyc-management/${id}/proof-of-address/`, { method: "GET" });
}

export type ManualTier2Data = {
  nin: string;
  nin_issued_date: string;
  pep_status: string;
  user_signature_url: string;
  front_id_url: string;
  user_photo_url: string;
  bill_proof_url: string;
  street: string;
  nearest_land_mark: string;
  city: string;
  local_government: string;
  state: string;
  zip_code: string;
  country_code: string;
};

export async function submitManualTier2Upgrade(id: string | number, data: ManualTier2Data) {
  return apiClient(`/user-kyc-management/${id}/manual-tier2-upgrade/`, {
    method: "POST",
    body: data,
  });
}

export async function submitManualTier2UpgradeWithFiles(id: string | number, data: Record<string, string | Blob>) {
  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const fd = new FormData();
  Object.entries(data).forEach(([key, value]) => {
    fd.append(key, value);
  });
  const res = await fetch(`${API_BASE}/user-kyc-management/${id}/manual-tier2-upgrade/`, {
    method: "PATCH",
    headers,
    body: fd,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = {}; }
  if (!res.ok) throw new Error(json.message || json.error || "Submission failed");
  return json;
}

export async function updateMetaAddressStatus(id: string | number, meta_address_status: string) {
  return apiClient(`/user-kyc-management/${id}/update-meta-address-status/`, {
    method: "PATCH",
    body: { meta_address_status },
  });
}

export type VerifyUserAddressData = {
  meter_number: string;
  meter_preference: string;
  meter_category: string;
};

export async function verifyUserAddress(id: string | number, data: VerifyUserAddressData) {
  return apiClient(`/user-kyc-management/${id}/verify-user-address/`, {
    method: "POST",
    body: data,
  });
}

export async function uploadAddressCertificate(id: string | number, file: File | Blob) {
  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const fd = new FormData();
  fd.append("address_certificate", file);
  const res = await fetch(`${API_BASE}/user-kyc-management/${id}/upload-address-certificate/`, {
    method: "PATCH",
    headers,
    body: fd,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = {}; }
  if (!res.ok) throw new Error(json.message || json.error || "Upload failed");
  return json;
}

/** A charge recorded against a transfer, e.g. its ₦50 stamp duty (an STD… record). */
export type TransactionCharge = { transaction_id: string; charge_type: string; amount: number; status: string };

export type TransactionEntry = {
  transaction_id: string;
  amount: number;
  /** The whole fee: provider_fee + eldorado_fee (bank transfer: ₦20). */
  fee: number;
  /** The provider's part of the fee (bank transfer: 9PSB's ₦10.75; card top-up: Interswitch's charge once confirmed; else 0). */
  provider_fee?: number | null;
  /** Eldorado's part of the fee (bank transfer: ₦9.25). */
  eldorado_fee?: number | null;
  /** amount + fee + stamp_duty. */
  total_amount: number;
  /** Stamp duty on the transfer (₦50 from ₦10,000), part of `total_amount`. */
  stamp_duty?: number | null;
  charges?: TransactionCharge[] | null;
  /** On a charge record: the transfer it belongs to. */
  parent_transaction_id?: string | null;
  charge_type?: string | null;
  transfer_amount?: number | null;
  transfer_total_amount?: number | null;
  sender: {
    id?: number;
    name: string;
    email?: string;
    account_number?: string | null;
    account_balance?: string | null;
    bank_name?: string | null;
    bank_code?: string | null;
    balance_before?: string | null;
    balance_after?: string | null;
  };
  receiver?: {
    name: string;
    bank_code?: string;
    bank_name?: string;
    account_number?: string;
    id?: number;
    email?: string;
  };
  receiver_account_number?: string;
  receiver_bank?: string;
  receiver_bank_code?: string;
  receiver_name?: string;
  transaction_type: string;
  type: string;
  status: string;
  narration?: string | null;
  timestamp: string;
  date: number;
  response?: Record<string, unknown> | null;
};

export type TransactionsResponse = {
  message: string;
  data: {
    count: number;
    currentPage: number;
    totalPages: number;
    nextPage: number | null;
    previousPage: number | null;
    data: TransactionEntry[];
  };
};

export async function fetchTransactions(page = 1, pageSize = 50, search?: string, status?: string) {
  let endpoint = `/transactions/histories/?page=${page}&page_size=${pageSize}`;
  if (search) endpoint += `&search=${encodeURIComponent(search)}`;
  if (status) endpoint += `&status=${encodeURIComponent(status)}`;
  return apiClient(endpoint, { method: "GET" }) as Promise<TransactionsResponse>;
}

export async function fetchTransactionDetail(transactionId: string) {
  return apiClient(`/transactions/histories/${transactionId}/`, { method: "GET" });
}

export type DisputeEntry = {
  id: number;
  transaction_id: string;
  tracking_number: string;
  reason: string;
  dispute_status: string;
  conversations: unknown[] | null;
  created_at: string;
  updated_at: string;
  user: number | null;
  resolved_by: number | null;
};

export type DisputesResponse = {
  message: string;
  data: {
    count: number;
    currentPage: number;
    totalPages: number;
    nextPage: number | null;
    previousPage: number | null;
    data: DisputeEntry[];
  };
};

export async function fetchDisputes(page = 1, pageSize = 50, search?: string) {
  let endpoint = `/transactions/disputes/?page=${page}&page_size=${pageSize}`;
  if (search) endpoint += `&search=${encodeURIComponent(search)}`;
  return apiClient(endpoint, { method: "GET" }) as Promise<DisputesResponse>;
}

export async function fetchDisputeDetail(id: string | number) {
  return apiClient(`/transactions/disputes/${id}/`, { method: "GET" });
}

export async function closeDispute(id: string | number) {
  return apiClient(`/transactions/disputes/${id}/close/`, { method: "PATCH" });
}

export type HealthStatus = {
  app: { status: string; message: string };
  services: Record<string, { status: string; message: string }>;
  overall_status: string;
  errors?: Record<string, string>;
};

export async function fetchHealthStatus() {
  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE}/staff/health/health/`, { headers });
  return res.json() as Promise<HealthStatus>;
}

const MISC_BASE = `${process.env.NEXT_PUBLIC_API_BASE}/misc`;

export async function sendBatchNotification(title: string, message: string) {
  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${MISC_BASE}/send-batch-notification`, {
    method: "POST",
    headers,
    body: JSON.stringify({ title, message }),
  });
  if (!res.ok) {
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = {}; }
    throw new Error(data.message || data.error || "Failed to send batch notification");
  }
  return res.json();
}

export type StaffWebhook = {
  id: number;
  user: string;
  event: string;
  amount: string;
  status: string;
  data: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

export type WebhooksResponse = {
  count: number;
  currentPage: number;
  totalPages: number;
  nextPage: number | null;
  previousPage: number | null;
  data: StaffWebhook[];
};

export async function fetchWebhooks(params?: { page?: number; search?: string; filter?: string }) {
  const searchParams = new URLSearchParams();
  searchParams.append("page_size", "50");
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== "") searchParams.append(key, String(value));
    });
  }
  const query = searchParams.toString();
  return apiClient(`/webhooks/${query ? `?${query}` : ""}`, { method: "GET" }) as Promise<WebhooksResponse>;
}

export async function fetchWebhookDetail(id: string | number) {
  return apiClient(`/webhooks/${id}`, { method: "GET" });
}

export async function fetchAllWebhookPayments(params?: { filter?: string }) {
  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let url = `${process.env.NEXT_PUBLIC_API_BASE}/staff/webhooks/`;
  if (params?.filter) {
    url += `?filter=${encodeURIComponent(params.filter)}`;
  }

  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error("Failed to fetch webhook payments");
  }
  return res.json() as Promise<WebhooksResponse>;
}

export type UserListItem = {
  id: number;
  name: string;
  email: string;
  phone: string;
  status: string;
  tier: string;
  kyc_status: string;
  balance: number;
  created_at: string;
};

export type UsersListResponse = {
  message: string;
  data: {
    count: number;
    currentPage: number;
    totalPages: number;
    nextPage: number | null;
    previousPage: number | null;
    data: UserListItem[];
    summary: {
      total_users: number;
      online_users: number;
      active_users: number;
      suspended_users: number;
      new_today: number;
    };
  };
};

export type LedgerEntry = {
  id: number;
  user: string;
  transaction_id: string;
  amount: string;
  balance_before: string;
  balance_after: string;
  transaction_type: string;
  types: "credit" | "debit";
  created_at: string;
  updated_at: string;
};

export type LedgerResponse = {
  message: string;
  data: {
    count: number;
    currentPage: number;
    totalPages: number;
    nextPage: number | null;
    previousPage: number | null;
    data: LedgerEntry[];
  };
};

export type UserDetail = {
  id: number;
  name: string;
  email: string;
  phone: string;
  status: string;
  tier: string;
  kyc_status: string;
  date_of_birth: string;
  gender: string;
  nationality: string;
  address: string;
  bvn: string;
  account_number: string;
  bank_name: string;
  bank_code: string;
  current_balance: number;
  available_balance: number;
  total_transactions: number;
  total_deposits: number;
  total_withdrawals: number;
  restriction: boolean;
  reasons_for_restriction: string | null;
  incorrect_attempts: number;
  created_at: string;
  last_login: string;
};

export type UserDetailResponse = {
  message: string;
  data: UserDetail;
};

export async function fetchUsers(params?: { page?: number; search?: string; status?: string; date_from?: string; date_to?: string }) {
  const searchParams = new URLSearchParams();
  searchParams.append("page_size", "50");
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== "") searchParams.append(key, String(value));
    });
  }
  const query = searchParams.toString();
  return apiClient(`/users/all-users/${query ? `?${query}` : ""}`, { method: "GET" }) as Promise<UsersListResponse>;
}

export async function fetchUserDetail(id: string | number) {
  return apiClient(`/users/user-detail/${id}/`, { method: "GET" }) as Promise<UserDetailResponse>;
}

export async function fetchUserLedger(id: string | number, page = 1, pageSize = 10) {
  return apiClient(`/users/user-detail/${id}/ledger/?page=${page}&page_size=${pageSize}`, { method: "GET" }) as Promise<LedgerResponse>;
}

export async function updateUserRestriction(
  id: string | number,
  data: { restriction: boolean; reasons_for_restriction?: string; incorrect_attempts?: number }
) {
  return apiClient(`/users/user-detail/${id}/restriction/`, {
    method: "PATCH",
    body: data,
  });
}

export async function reconcileUserWallet(userId: number) {
  return apiClient("/users/reconcile-user-wallet/", {
    method: "POST",
    body: { user_id: userId },
  });
}

export type StatementFileFormat = "xlsx" | "pdf" | "csv";

export async function downloadUserTransactionStatement(params: {
  start_date: string;
  end_date: string;
  user_id: string | number;
  file_format: StatementFileFormat;
}) {
  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const searchParams = new URLSearchParams({
    start_date: params.start_date,
    end_date: params.end_date,
    user_id: String(params.user_id),
    file_format: params.file_format,
  });

  const res = await fetch(`${API_BASE}/transactions/statement/?${searchParams.toString()}`, { headers });

  if (!res.ok) {
    let msg = "Failed to download statement";
    try {
      const json = await res.json();
      msg = json.message || json.error || msg;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }

  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `transaction_statement_${params.user_id}_${params.start_date}_${params.end_date}.${params.file_format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export async function sendMailToUser(email: string, subject: string, message: string) {
  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${MISC_BASE}/send-mail-to-user`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, subject, message }),
  });
  if (!res.ok) {
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = {}; }
    throw new Error(data.message || data.error || "Failed to send email");
  }
  return res.json();
}
