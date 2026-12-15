/** Money arrives as JSON numbers per the contract, but some serializers emit decimal strings. Accept both. */
export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function formatMoney(value: unknown): string {
  const n = toNumber(value);
  if (n === null) return "—";
  return `₦${n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatCount(value: unknown): string {
  const n = toNumber(value);
  return n === null ? "—" : n.toLocaleString("en-NG");
}

export function formatDateTime(value: unknown): string {
  if (!value || typeof value !== "string") return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-NG", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "net_inflow" → "Net inflow" */
export function labelize(key: string): string {
  const s = key.replace(/_/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Keys in finance reports that are counts rather than amounts. */
export function isCountKey(key: string): boolean {
  return key === "count" || key.endsWith("_count");
}

/** Keys in finance reports that are percentages (e.g. bill audit `net_margin_rate`). */
export function isRateKey(key: string): boolean {
  return key.endsWith("_rate");
}

/** A percentage, e.g. 1.4 → "1.40%". */
export function formatPercent(value: unknown): string {
  const n = toNumber(value);
  return n === null ? "—" : `${n.toFixed(2)}%`;
}

/** Format a value from a finance report row based on its key. */
export function formatMetric(key: string, value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "string" && toNumber(value) === null) return value;
  if (isCountKey(key)) return formatCount(value);
  if (isRateKey(key)) return formatPercent(value);
  if (typeof value === "number" || toNumber(value) !== null) return formatMoney(value);
  return String(value);
}

/** Build a query string, dropping empty values. Returns "" or "?a=1&b=2". */
export function toQuery(params: Record<string, unknown> | undefined): string {
  if (!params) return "";
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) value.forEach((v) => sp.append(key, String(v)));
    else sp.append(key, String(value));
  }
  const q = sp.toString();
  return q ? `?${q}` : "";
}

export function errorMessage(err: unknown, fallback = "Something went wrong"): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** Money in any currency, e.g. "₦1,500.00" or "$5.00"; "—" when missing. */
export function formatCurrency(value: unknown, currency: string | null | undefined = "NGN"): string {
  const n = toNumber(value);
  if (n === null) return "—";
  const cur = (currency || "NGN").toUpperCase();
  try {
    return new Intl.NumberFormat(cur === "NGN" ? "en-NG" : "en-US", { style: "currency", currency: cur }).format(n);
  } catch {
    return `${cur} ${n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
