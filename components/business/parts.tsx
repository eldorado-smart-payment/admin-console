"use client";

/** Shared pieces of the Payment links & invoices section. */
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Alert, Field, Modal, Tag, btnDanger, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage, formatCount } from "@/lib/format";
import {
  BULK_DELETE_MAX, REASON_MAX, invoiceState, linkState, type BulkDeleteResult, type Invoice, type Owner, type PaymentLink, type RecordAction,
} from "@/lib/businessApi";

/** An ApiError, or a `useApi` result, that the server refused with 401/403. */
export function forbidden(err: unknown) {
  const status = err instanceof ApiError ? err.status : err && typeof err === "object" && "status" in err ? (err as { status: unknown }).status : null;
  return status === 403 || status === 401;
}

export function NoAccess({ what, permission }: { what: string; permission: string }) {
  return (
    <Alert tone="info">
      {what} need the <b>{permission}</b> permission. Ask a superadmin to grant it in Roles.
    </Alert>
  );
}

export function OwnerCell({ owner }: { owner: Owner | null }) {
  if (!owner) return <span className="text-outline">—</span>;
  return (
    <div className="min-w-0">
      <Link href={`/users/${owner.id}`} className="font-bold text-secondary hover:underline" onClick={(e) => e.stopPropagation()}>
        {owner.name || owner.username || owner.email || `#${owner.id}`}
      </Link>
      <p className="text-[11px] text-on-surface-variant truncate">{[owner.email, owner.phone_number].filter(Boolean).join(" · ")}</p>
    </div>
  );
}

const STATE_TAG: Record<string, { tone: "green" | "red" | "amber" | "blue" | "grey"; label: string }> = {
  active: { tone: "green", label: "Active" },
  inactive: { tone: "amber", label: "Switched off" },
  completed: { tone: "blue", label: "Completed" },
  deleted: { tone: "grey", label: "Deleted" },
  paid: { tone: "green", label: "Paid" },
  rejected: { tone: "red", label: "Rejected" },
  overdue: { tone: "red", label: "Overdue" },
  unpaid: { tone: "amber", label: "Unpaid" },
};

export function LinkStateTag({ link }: { link: Pick<PaymentLink, "is_deleted" | "is_completed" | "is_active"> }) {
  const s = STATE_TAG[linkState(link)];
  return <Tag tone={s.tone}>{s.label}</Tag>;
}

/** An invoice's payment state, plus "switched off" when it's off but otherwise unpaid-looking. */
export function InvoiceStateTag({ invoice }: { invoice: Pick<Invoice, "is_deleted" | "is_paid" | "is_rejected" | "is_overdue" | "is_active"> }) {
  const s = STATE_TAG[invoiceState(invoice)];
  return (
    <span className="inline-flex gap-1 flex-wrap">
      <Tag tone={s.tone}>{s.label}</Tag>
      {invoice.is_overdue && !invoice.is_active && !invoice.is_deleted && <Tag tone="red">Overdue</Tag>}
    </span>
  );
}

// ─── Actions ────────────────────────────────────────────────────────────────

export const ACTION_TEXT: Record<RecordAction, { label: string; icon: string; danger?: boolean }> = {
  deactivate: { label: "Switch off", icon: "toggle_off" },
  activate: { label: "Switch on", icon: "toggle_on" },
  restore: { label: "Restore", icon: "restore_from_trash" },
  delete: { label: "Delete", icon: "delete", danger: true },
};

/** What each action does, for a payment link or an invoice. */
export function actionEffect(action: RecordAction, noun: "payment link" | "invoice"): string {
  if (action === "deactivate") return `Its public pay page stops working until someone switches it back on.`;
  if (action === "activate") return `Its pay page works again and it can take payments.`;
  if (action === "restore") return `Brings the ${noun} back switched off. Switch it on afterwards if it should take payments again.`;
  return `A soft delete: the ${noun} is kept but marked deleted and switched off, and its pay page stops working. It can be restored.`;
}

/** Action buttons for one record; unavailable ones are shown disabled with the reason. */
export function ActionButtons({ actions, onPick, compact }: {
  actions: { action: RecordAction; disabled?: string }[];
  onPick: (a: RecordAction) => void;
  compact?: boolean;
}) {
  return (
    <span className="inline-flex flex-wrap gap-2">
      {actions.map(({ action, disabled }) => {
        const t = ACTION_TEXT[action];
        const cls = compact ? `text-label-md font-bold hover:underline disabled:opacity-40 disabled:no-underline ${t.danger ? "text-error" : "text-secondary"}` : t.danger ? btnDanger : btnSecondary;
        return (
          <button
            key={action}
            type="button"
            className={cls}
            disabled={!!disabled}
            title={disabled}
            onClick={(e) => {
              e.stopPropagation();
              onPick(action);
            }}
          >
            {!compact && <Icon name={t.icon} className="text-[16px]" />} {t.label}
          </button>
        );
      })}
    </span>
  );
}

/**
 * Asks for the reason every write needs, then runs it. Used for one record
 * (`run` returns the server's message) and for bulk delete.
 */
export function ReasonModal({ title, effect, button, danger, onClose, run, children }: {
  title: string;
  effect: React.ReactNode;
  button: string;
  danger?: boolean;
  onClose: () => void;
  run: (reason: string) => Promise<void>;
  children?: React.ReactNode;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const r = reason.trim();
    if (!r) return;
    setBusy(true);
    setError(null);
    let failure: unknown = null;
    let ok = false;
    try {
      await run(r);
      ok = true;
    } catch (err) {
      failure = err;
    }
    setBusy(false);
    if (!ok) setError(forbidden(failure) ? "You don't have permission to do this." : errorMessage(failure, "That didn't work"));
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={danger ? btnDanger : btnPrimary} onClick={submit} disabled={busy || !reason.trim()}>
            {busy ? "Working…" : button}
          </button>
        </>
      }
    >
      <p className="text-body-sm text-on-surface-variant">{effect}</p>
      {children}
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Reason" hint={`Required. Saved in the staff activity log. ${reason.length}/${REASON_MAX}`}>
        <textarea className={`${inputCls} min-h-20`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={REASON_MAX} autoFocus />
      </Field>
    </Modal>
  );
}

// ─── Bulk selection ─────────────────────────────────────────────────────────

/** Ticked rows, kept across pages (up to the bulk-delete limit). */
export function useSelection() {
  const [ids, setIds] = useState<number[]>([]);
  const has = (id: number) => ids.includes(id);
  const toggle = (id: number) => setIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= BULK_DELETE_MAX ? s : [...s, id]));
  const setMany = (list: number[], on: boolean) =>
    setIds((s) => (on ? [...s, ...list.filter((id) => !s.includes(id))].slice(0, BULK_DELETE_MAX) : s.filter((id) => !list.includes(id))));
  const clear = () => setIds([]);
  return { ids, has, toggle, setMany, clear };
}

/** The tick-box column: header ticks this page's deletable rows. */
export function selectColumn<T extends { id: number; is_deleted: boolean }>(sel: ReturnType<typeof useSelection>, rows: T[]) {
  const selectable = rows.filter((r) => !r.is_deleted).map((r) => r.id);
  const all = selectable.length > 0 && selectable.every((id) => sel.has(id));
  return {
    key: "select",
    header: (
      <input type="checkbox" aria-label="Select this page" checked={all} disabled={!selectable.length} onChange={(e) => sel.setMany(selectable, e.target.checked)} />
    ),
    render: (r: T) => (
      <input
        type="checkbox"
        aria-label={`Select ${r.id}`}
        checked={sel.has(r.id)}
        disabled={r.is_deleted}
        title={r.is_deleted ? "Already deleted" : undefined}
        onClick={(e) => e.stopPropagation()}
        onChange={() => sel.toggle(r.id)}
      />
    ),
  };
}

export function SelectionBar({ count, noun, onDelete, onClear }: { count: number; noun: string; onDelete: () => void; onClear: () => void }) {
  if (!count) return null;
  return (
    <div className="sticky top-2 z-10 flex flex-wrap items-center gap-3 rounded-xl bg-primary text-on-primary px-4 py-2 shadow-lg">
      <span className="text-body-sm font-bold">
        {formatCount(count)} {noun}
        {count === 1 ? "" : "s"} selected{count >= BULK_DELETE_MAX ? ` (the most at once)` : ""}
      </span>
      <button className="text-body-sm underline opacity-90 hover:opacity-100" onClick={onClear}>Clear</button>
      <button className={`${btnDanger} ml-auto`} onClick={onDelete}>
        <Icon name="delete" className="text-[16px]" /> Delete {formatCount(count)}
      </button>
    </div>
  );
}

/** "2 deleted. 1 skipped (missing or already deleted): #999." */
export function bulkSummary(r: BulkDeleteResult, noun: string) {
  const skipped = r.skipped_ids?.length ? ` ${r.skipped_ids.length} skipped (missing or already deleted): ${r.skipped_ids.map((i) => `#${i}`).join(", ")}.` : "";
  return `${formatCount(r.deleted)} ${noun}${r.deleted === 1 ? "" : "s"} deleted.${skipped}`;
}

/** "List | Metrics" inside the payment links or invoices tab. */
export function AreaSwitch({ base, current }: { base: "/business/links" | "/business/invoices"; current: "list" | "metrics" }) {
  const item = (href: string, label: string, on: boolean) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`px-3 py-1.5 rounded-full text-[12px] font-bold border ${on ? "bg-primary text-on-primary border-primary" : "border-outline-variant text-on-surface-variant hover:border-primary"}`}
    >
      {label}
    </Link>
  );
  return (
    <nav className="flex gap-1" aria-label="View">
      {item(base, "List", current === "list")}
      {item(`${base}/metrics`, "Metrics", current === "metrics")}
    </nav>
  );
}

/** A long link with open and copy buttons. */
export function CopyLink({ href }: { href: string | null }) {
  const [copied, setCopied] = useState(false);
  if (!href) return <span className="text-outline">—</span>;
  return (
    <span className="inline-flex items-center gap-2 min-w-0 max-w-full">
      <a href={href} target="_blank" rel="noopener noreferrer" className="text-secondary font-bold hover:underline truncate" title={href}>
        {href.replace(/^https?:\/\//, "")}
      </a>
      <button
        type="button"
        className="text-outline hover:text-primary shrink-0"
        aria-label="Copy link"
        title={copied ? "Copied" : "Copy"}
        onClick={() => {
          navigator.clipboard?.writeText(href).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }, () => {});
        }}
      >
        <Icon name={copied ? "check" : "content_copy"} className="text-[16px]" />
      </button>
    </span>
  );
}

/** Shared filters for both metrics pages: period and one customer. */
export function MetricsFilters({ filters, set, reset }: {
  filters: { start_date: string; end_date: string; user: string };
  set: (k: "start_date" | "end_date" | "user", v: string) => void;
  reset: () => void;
}) {
  return (
    <div className="bg-white p-3 sm:p-4 flex flex-wrap items-end gap-3 rounded-xl border border-outline-variant shadow-sm max-sm:*:w-full">
      <label className="block w-40">
        <span className="block text-[10px] font-bold text-outline uppercase mb-1">Created from</span>
        <input className={inputCls} type="date" value={filters.start_date} onChange={(e) => set("start_date", e.target.value)} />
      </label>
      <label className="block w-40">
        <span className="block text-[10px] font-bold text-outline uppercase mb-1">To</span>
        <input className={inputCls} type="date" value={filters.end_date} min={filters.start_date || undefined} onChange={(e) => set("end_date", e.target.value)} />
      </label>
      <label className="block w-36">
        <span className="block text-[10px] font-bold text-outline uppercase mb-1">Customer id</span>
        <input className={inputCls} inputMode="numeric" value={filters.user} onChange={(e) => set("user", e.target.value.replace(/\D/g, ""))} placeholder="All customers" />
      </label>
      <span className="text-[11px] text-outline pb-2">Leave the dates empty for all time.</span>
      <button className="ml-auto pb-1.5 text-secondary font-bold text-label-md hover:underline" onClick={reset}>Clear filters</button>
    </div>
  );
}

export function periodText(p: { start_date: string | null; end_date: string | null } | undefined) {
  if (!p || (!p.start_date && !p.end_date)) return "All time";
  return `${p.start_date ?? "the start"} to ${p.end_date ?? "today"}`;
}

/** "2026-07" → "Jul 2026" */
export function monthLabel(m: string) {
  const d = new Date(`${m}-01T00:00:00`);
  return Number.isNaN(d.getTime()) ? m : d.toLocaleDateString("en-NG", { month: "short", year: "numeric" });
}
