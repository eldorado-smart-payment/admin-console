"use client";

/**
 * Shared building blocks for the staff pages (admin, finance audit, banks, logs).
 * Styling follows the existing pages (webhooks, disputes).
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { errorMessage, labelize } from "@/lib/format";
import type { ExportFormat, Paginated } from "@/lib/staffApi";

// ─── Class names ────────────────────────────────────────────────────────────

export const inputCls =
  "w-full px-2 py-1.5 text-body-sm border border-outline-variant rounded bg-white focus:outline-none focus:ring-2 focus:ring-secondary-container disabled:bg-surface-container-low disabled:text-outline";
export const btnPrimary =
  "inline-flex items-center justify-center gap-1 px-3 py-2 bg-primary text-on-primary rounded-lg text-label-md font-bold hover:opacity-90 transition-all disabled:opacity-50 disabled:cursor-not-allowed";
export const btnSecondary =
  "inline-flex items-center justify-center gap-1 px-3 py-2 border border-outline-variant bg-white rounded-lg text-label-md font-bold text-on-surface hover:bg-surface-container-low transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
export const btnDanger =
  "inline-flex items-center justify-center gap-1 px-3 py-2 bg-error text-on-error rounded-lg text-label-md font-bold hover:opacity-90 transition-all disabled:opacity-50 disabled:cursor-not-allowed";
export const btnLink = "text-secondary font-bold text-label-md hover:underline disabled:opacity-50";

// ─── Layout ─────────────────────────────────────────────────────────────────

export function PageHeader({
  crumbs,
  title,
  description,
  actions,
}: {
  crumbs: string[];
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
      <div className="min-w-0">
        <nav className="flex flex-wrap gap-1 text-[10px] text-outline mb-1 uppercase tracking-widest font-semibold">
          {crumbs.map((c, i) => (
            <span key={c} className={i === crumbs.length - 1 ? "text-secondary" : ""}>
              {i > 0 && <span className="mr-1 text-outline">/</span>}
              {c}
            </span>
          ))}
        </nav>
        <h2 className="text-headline-md sm:text-headline-lg text-on-surface break-words">{title}</h2>
        {description && <p className="text-on-surface-variant text-body-sm sm:text-body-md">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function Panel({ title, actions, children, className = "" }: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-white rounded-xl border border-outline-variant shadow-sm overflow-hidden ${className}`}>
      {(title || actions) && (
        <div className="px-4 py-3 border-b border-outline-variant flex flex-wrap gap-2 justify-between items-center">
          {title && <h3 className="text-body-lg font-bold text-primary">{title}</h3>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export type Tab = {
  href: string;
  label: string;
  /** Match only the exact path (use for a section's index tab). */
  exact?: boolean;
  /** Other path prefixes that should also mark this tab active. */
  also?: string[];
};

export function SectionTabs({ tabs }: { tabs: Tab[] }) {
  const pathname = usePathname() ?? "";
  const under = (prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);
  return (
    <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-outline-variant">
      {tabs.map((t) => {
        const active = (t.exact ? pathname === t.href : under(t.href)) || (t.also ?? []).some(under);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`px-3 py-2 text-body-sm whitespace-nowrap border-b-2 -mb-px transition-colors ${
              active
                ? "border-secondary text-primary font-bold"
                : "border-transparent text-on-surface-variant hover:text-primary"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}

// ─── Feedback ───────────────────────────────────────────────────────────────

const alertStyles = {
  error: "bg-error-container text-on-error-container border-red-200",
  success: "bg-green-50 text-green-800 border-green-200",
  warning: "bg-[#FFF8E1] text-[#7a5900] border-[#f0bf56]",
  info: "bg-surface-container-low text-on-surface border-outline-variant",
};
const alertIcons = { error: "error", success: "check_circle", warning: "warning", info: "info" };

export function Alert({ tone = "info", children, onClose }: {
  tone?: keyof typeof alertStyles;
  children: ReactNode;
  onClose?: () => void;
}) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-body-sm ${alertStyles[tone]}`}>
      <Icon name={alertIcons[tone]} className="text-[18px] mt-0.5" />
      <div className="flex-1 min-w-0 break-words">{children}</div>
      {onClose && (
        <button onClick={onClose} aria-label="Dismiss" className="opacity-60 hover:opacity-100">
          <Icon name="close" className="text-[18px]" />
        </button>
      )}
    </div>
  );
}

export function Loading({ label = "Loading..." }: { label?: string }) {
  return <div className="p-6 text-center text-body-sm text-on-surface-variant">{label}</div>;
}

/** Notice shown after an action: { tone, text } or null. */
export type Notice = { tone: "success" | "error" | "warning" | "info"; text: string } | null;

export function NoticeBar({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  if (!notice) return null;
  return <Alert tone={notice.tone} onClose={onClose}>{notice.text}</Alert>;
}

// ─── Tags ───────────────────────────────────────────────────────────────────

const tagTones: Record<string, string> = {
  green: "bg-[#E8F5E9] text-[#2E7D32]",
  red: "bg-[#FFEBEE] text-[#C62828]",
  amber: "bg-[#FFF3E0] text-[#EF6C00]",
  blue: "bg-[#E3F2FD] text-[#1565C0]",
  grey: "bg-[#ECEFF1] text-[#546E7A]",
};

const toneByValue: Record<string, keyof typeof tagTones> = {
  completed: "green", settled: "green", matched: "green", reconciled: "green", resolved: "green",
  active: "green", true: "green", succeeded: "green", inflow: "green", credit: "green",
  failed: "red", mismatch: "red", amount_mismatch: "red", missing_internal: "red", missing_provider: "red",
  suspended: "red", inactive: "red", false: "red", outflow: "red", debit: "red", fee_mismatch: "red",
  pending: "amber", processing: "amber", unsettled: "amber", unmatched: "amber", unknown: "amber",
  reversed: "amber", invited: "amber", on_leave: "amber", stuck_pending: "amber", balance_variance: "amber",
  open: "blue", parsed: "blue", internal: "blue", superadmin: "blue",
  // Email broadcasts
  sent: "green", delivered: "green", sending: "amber", delayed: "amber", opened: "blue", clicked: "blue",
  bounced: "red", complained: "red", rejected: "red",
  // Cashback and bulk transfers
  earn: "green", spend: "blue", refund: "blue", earn_reversal: "red", partially_completed: "amber", scheduled: "blue",
  // Account migration
  ok: "green", success: "green", done: "green", error: "red", skipped: "grey", needs_review: "amber", in_progress: "blue", running: "blue", paused: "amber", cancelled: "grey",
};

export function Tag({ value, tone, children }: { value?: string | boolean | null; tone?: keyof typeof tagTones; children?: ReactNode }) {
  const key = String(value ?? "").toLowerCase();
  const t = tone ?? toneByValue[key] ?? "grey";
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] leading-4 font-bold uppercase whitespace-nowrap ${tagTones[t]}`}>
      {children ?? (value === null || value === undefined || value === "" ? "—" : String(value).replace(/_/g, " "))}
    </span>
  );
}

// ─── Forms ──────────────────────────────────────────────────────────────────

export function Field({ label, hint, children, className = "" }: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-[10px] font-bold text-outline uppercase mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-outline mt-1">{hint}</span>}
    </label>
  );
}

export function SelectField({ label, value, onChange, options, placeholder = "All", className = "w-44" }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly (string | { value: string; label: string })[];
  placeholder?: string | null;
  className?: string;
}) {
  return (
    <Field label={label} className={className}>
      <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>
        {placeholder !== null && <option value="">{placeholder}</option>}
        {options.map((o) => {
          const opt = typeof o === "string" ? { value: o, label: labelize(o) } : o;
          return <option key={opt.value} value={opt.value}>{opt.label}</option>;
        })}
      </select>
    </Field>
  );
}

export function TextField({ label, value, onChange, placeholder, type = "text", className = "w-44" }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  className?: string;
}) {
  return (
    <Field label={label} className={className}>
      <input className={inputCls} type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/**
 * A text input that only reports its value after the user stops typing,
 * so list pages don't fire a request per keystroke.
 */
export function SearchField({ label = "Search", value, onChange, placeholder, className = "flex-1 min-w-[200px]" }: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [local, setLocal] = useState(value);
  // Follow outside changes to `value` (e.g. "Clear filters") without an effect.
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setLocal(value);
  }
  useEffect(() => {
    if (local === value) return;
    const t = setTimeout(() => onChange(local), 400);
    return () => clearTimeout(t);
  }, [local, value, onChange]);
  return (
    <Field label={label} className={className}>
      <div className="relative">
        <input className={`${inputCls} pr-7`} value={local} placeholder={placeholder} onChange={(e) => setLocal(e.target.value)} />
        <Icon name="search" className="absolute right-2 top-1/2 -translate-y-1/2 text-sm text-outline" />
      </div>
    </Field>
  );
}

export const BOOL_OPTIONS = [
  { value: "true", label: "Yes" },
  { value: "false", label: "No" },
];

export function FilterBar({ children, onReset }: { children: ReactNode; onReset?: () => void }) {
  return (
    // Below `sm` every field takes the full width, whatever width it asks for.
    <div className="bg-white p-3 sm:p-4 flex flex-wrap items-end gap-3 rounded-xl border border-outline-variant shadow-sm max-sm:*:w-full max-sm:*:min-w-0">
      {children}
      {onReset && (
        <button className={`${btnLink} ml-auto pb-1.5 max-sm:text-left`} onClick={onReset}>
          Clear filters
        </button>
      )}
    </div>
  );
}

// ─── Tables ─────────────────────────────────────────────────────────────────

export type Column<T> = {
  key: string;
  header: ReactNode;
  render?: (row: T) => ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
  /** Makes the column sortable: click its header to sort by this value. */
  sortValue?: (row: T) => number | string | null | undefined;
};

export function DataTable<T>({ columns, rows, rowKey, loading, error, empty = "No records found.", onRowClick, pinned, rowClassName }: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string | number;
  loading?: boolean;
  error?: string | null;
  empty?: string;
  onRowClick?: (row: T) => void;
  /** Rows that stay at the top, whatever the sort. */
  pinned?: (row: T) => boolean;
  /** Replaces a row's default background and hover colour. */
  rowClassName?: (row: T) => string | undefined;
}) {
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  if (error) return <div className="p-4"><Alert tone="error">{error}</Alert></div>;
  if (loading && rows.length === 0) return <Loading />;
  if (rows.length === 0) return <div className="p-6 text-center text-body-sm text-on-surface-variant">{empty}</div>;
  const alignCls = (a?: string) => (a === "right" ? "text-right" : a === "center" ? "text-center" : "text-left");
  const sortCol = sort && columns.find((c) => c.key === sort.key && c.sortValue);
  let shown = rows;
  const val = sortCol ? sortCol.sortValue : undefined;
  if (val && sort) {
    shown = [...rows].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (x === y) return 0;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      const cmp = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return sort.desc ? -cmp : cmp;
    });
  }
  if (pinned) shown = [...shown.filter(pinned), ...shown.filter((r) => !pinned(r))];
  return (
    <div className={`overflow-x-auto ${loading ? "opacity-60" : ""}`}>
      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-primary">
            {columns.map((c) => (
              <th
                key={c.key}
                aria-sort={sort?.key === c.key ? (sort.desc ? "descending" : "ascending") : undefined}
                className={`px-3 py-3 font-semibold text-[11px] text-on-primary uppercase tracking-wider whitespace-nowrap ${alignCls(c.align)}`}
              >
                {c.sortValue ? (
                  <button
                    type="button"
                    className="inline-flex items-center gap-0.5 uppercase hover:underline"
                    title="Sort by this column"
                    onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, desc: !s.desc } : { key: c.key, desc: c.align === "right" }))}
                  >
                    {c.header}
                    <Icon
                      name={sort?.key === c.key ? (sort.desc ? "arrow_downward" : "arrow_upward") : "unfold_more"}
                      className={`text-[13px] ${sort?.key === c.key ? "" : "opacity-50"}`}
                    />
                  </button>
                ) : (
                  c.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">
          {shown.map((row, i) => (
            <tr
              key={rowKey(row, i)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`${rowClassName?.(row) ?? "hover:bg-[#f0f4ff]"} transition-colors ${onRowClick ? "cursor-pointer" : ""}`}
            >
              {columns.map((c) => (
                <td key={c.key} className={`px-3 py-2.5 text-[13px] text-on-surface ${alignCls(c.align)} ${c.className ?? ""}`}>
                  {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ meta, onPage }: { meta: Paginated<unknown> | null | undefined; onPage: (p: number) => void }) {
  if (!meta) return null;
  const { currentPage, totalPages, count } = meta;
  const start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
  const pages = Array.from({ length: Math.min(5, totalPages) }, (_, i) => start + i);
  return (
    <div className="px-4 py-3 bg-surface-container-lowest flex flex-col sm:flex-row justify-between items-center gap-3 border-t border-outline-variant">
      <p className="text-label-md text-outline">
        Page {currentPage} of {Math.max(totalPages, 1)} ({count.toLocaleString()} total)
      </p>
      <div className="flex gap-1">
        <button
          aria-label="Previous page"
          className="w-8 h-8 flex items-center justify-center rounded border border-outline-variant hover:bg-surface-container disabled:opacity-30 disabled:cursor-not-allowed"
          disabled={!meta.previousPage}
          onClick={() => onPage(currentPage - 1)}
        >
          <Icon name="chevron_left" className="text-sm" />
        </button>
        {pages.map((p) => (
          <button
            key={p}
            className={`w-8 h-8 flex items-center justify-center rounded text-label-md ${
              p === currentPage ? "bg-primary text-on-primary" : "border border-outline-variant hover:bg-surface-container"
            }`}
            onClick={() => onPage(p)}
          >
            {p}
          </button>
        ))}
        <button
          aria-label="Next page"
          className="w-8 h-8 flex items-center justify-center rounded border border-outline-variant hover:bg-surface-container disabled:opacity-30 disabled:cursor-not-allowed"
          disabled={!meta.nextPage}
          onClick={() => onPage(currentPage + 1)}
        >
          <Icon name="chevron_right" className="text-sm" />
        </button>
      </div>
    </div>
  );
}

/** Key/value grid for detail pages. */
export function DetailGrid({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 p-4">
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <dt className="text-[10px] font-bold text-outline uppercase">{it.label}</dt>
          <dd className="text-body-sm text-on-surface break-words">{it.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="m-4 p-3 bg-surface-container-low rounded-lg text-[12px] overflow-auto max-h-96 whitespace-pre-wrap break-all">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

export function StatCard({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "warn" | "bad" | "good" }) {
  const border = tone === "bad" ? "border-l-4 border-l-error" : tone === "warn" ? "border-l-4 border-l-secondary-container" : tone === "good" ? "border-l-4 border-l-green-600" : "";
  return (
    <div className={`bg-white p-4 rounded-xl border border-outline-variant ${border}`}>
      <p className="text-[10px] text-outline uppercase tracking-wider font-bold mb-1">{label}</p>
      <p className="text-body-lg sm:text-headline-md font-bold text-primary tabular-nums break-words">{value}</p>
      {sub && <p className="text-[11px] text-on-surface-variant mt-1">{sub}</p>}
    </div>
  );
}

// ─── Modal ──────────────────────────────────────────────────────────────────

export function Modal({ title, onClose, children, footer, wide }: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    // A bottom sheet on phones, a centred dialog from `sm` up.
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/40" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className={`bg-white rounded-t-xl sm:rounded-xl shadow-xl w-full ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"} max-h-[92dvh] sm:max-h-[90vh] flex flex-col`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-outline-variant flex justify-between items-center gap-2">
          <h3 className="text-body-lg font-bold text-primary min-w-0 break-words">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="text-outline hover:text-primary">
            <Icon name="close" />
          </button>
        </div>
        <div className="p-4 overflow-y-auto space-y-3">{children}</div>
        {footer && <div className="px-4 py-3 border-t border-outline-variant flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

// ─── Export ─────────────────────────────────────────────────────────────────

export function ExportButtons({ onExport }: { onExport: (format: ExportFormat) => Promise<void> }) {
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (format: ExportFormat) => {
    setBusy(format);
    setError(null);
    try {
      await onExport(format);
    } catch (err) {
      setError(errorMessage(err, "Export failed"));
    }
    setBusy(null);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {error && <span className="text-[11px] text-error max-w-60 truncate" title={error}>{error}</span>}
      <button className={btnSecondary} disabled={busy !== null} onClick={() => run("csv")}>
        <Icon name="download" className="text-[16px]" />
        {busy === "csv" ? "Exporting…" : "CSV"}
      </button>
      <button className={btnSecondary} disabled={busy !== null} onClick={() => run("xlsx")}>
        <Icon name="download" className="text-[16px]" />
        {busy === "xlsx" ? "Exporting…" : "XLSX"}
      </button>
    </div>
  );
}

/** Returns the default finance range (month to date) as YYYY-MM-DD strings. */
export function monthToDate(): { from: string; to: string } {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return { from: `${today.slice(0, 8)}01`, to: today };
}
