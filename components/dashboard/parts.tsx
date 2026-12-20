"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/** A local calendar day as YYYY-MM-DD (the finance endpoints count days in local time). */
export function localDay(daysAgo = 0, from = new Date()) {
  const d = new Date(from);
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** "3 min ago", "2 h ago", or the date for anything older than a day. */
export function timeAgo(iso: string | null | undefined, now: number) {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const mins = Math.round((now - t) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" });
}

type Tone = "bad" | "warn" | "good" | "neutral";

const toneStyles: Record<Tone, { ring: string; icon: string; value: string }> = {
  bad: { ring: "border-error/40 bg-error-container/30", icon: "bg-error text-on-error", value: "text-error" },
  warn: { ring: "border-[#EF6C00]/30 bg-[#FFF3E0]/60", icon: "bg-[#EF6C00] text-white", value: "text-[#B45309]" },
  good: { ring: "border-outline-variant bg-white", icon: "bg-[#E8F5E9] text-[#2E7D32]", value: "text-primary" },
  neutral: { ring: "border-outline-variant bg-white", icon: "bg-surface-container text-on-surface-variant", value: "text-primary" },
};

/** One "needs attention" tile: a count that links to where it's dealt with. */
export function AttentionCard({ href, icon, label, value, hint, tone, loading }: {
  href: string;
  icon: string;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone: Tone;
  loading?: boolean;
}) {
  const s = toneStyles[loading ? "neutral" : tone];
  return (
    <Link
      href={href}
      className={`group flex items-start gap-3 rounded-xl border p-4 transition-all hover:shadow-md hover:-translate-y-0.5 ${s.ring}`}
    >
      <span className={`shrink-0 w-10 h-10 rounded-lg grid place-items-center ${s.icon}`}>
        <Icon name={icon} className="text-[20px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] uppercase tracking-wider font-bold text-on-surface-variant">{label}</span>
        <span className={`block text-headline-md font-bold tabular-nums ${s.value}`}>
          {loading ? <span className="inline-block w-10 h-6 rounded bg-surface-container animate-pulse align-middle" /> : value}
        </span>
        {hint && !loading && <span className="block text-[11px] text-on-surface-variant mt-0.5 truncate">{hint}</span>}
      </span>
      <Icon name="chevron_right" className="text-outline group-hover:text-primary transition-colors" />
    </Link>
  );
}

/** A headline figure for today, with yesterday's for comparison. */
export function KpiCard({ label, icon, value, yesterday, accent, loading }: {
  label: string;
  icon: string;
  value: ReactNode;
  yesterday?: ReactNode;
  accent: string;
  loading?: boolean;
}) {
  return (
    <div className="bg-white rounded-xl border border-outline-variant p-4 relative overflow-hidden">
      <span className={`absolute inset-x-0 top-0 h-1 ${accent}`} />
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wider font-bold text-on-surface-variant">{label}</p>
        <Icon name={icon} className="text-outline text-[20px]" />
      </div>
      <p className="mt-2 text-headline-md font-bold text-primary tabular-nums break-words">
        {loading ? <span className="inline-block w-32 h-7 rounded bg-surface-container animate-pulse" /> : value}
      </p>
      <p className="text-[11px] text-on-surface-variant mt-1 tabular-nums">
        {loading ? " " : <>Yesterday: {yesterday ?? "—"}</>}
      </p>
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 mb-2">
      <h3 className="text-[11px] uppercase tracking-widest font-bold text-outline">{children}</h3>
      {action}
    </div>
  );
}

export function EmptyRow({ cols, children }: { cols: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className="px-4 py-6 text-center text-body-sm text-on-surface-variant">{children}</td>
    </tr>
  );
}

export function SkeletonRows({ cols, rows = 4 }: { cols: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r}>
          {Array.from({ length: cols }, (_, c) => (
            <td key={c} className="px-4 py-3">
              <span className="block h-4 rounded bg-surface-container animate-pulse" style={{ width: `${60 + ((r + c) % 3) * 15}%` }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export const th = "px-4 py-2.5 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider";
export const td = "px-4 py-3 text-body-sm";
