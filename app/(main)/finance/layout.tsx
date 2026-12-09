"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";

type Item = { href: string; label: string; exact?: boolean };
type Group = { label: string; icon: string; items: Item[] };

/** The finance audit, grouped by the job an auditor is doing. */
const GROUPS: Group[] = [
  {
    label: "Overview",
    icon: "monitoring",
    items: [
      { href: "/finance", label: "Audit overview", exact: true },
      { href: "/finance/trend", label: "Daily trend" },
    ],
  },
  {
    label: "Revenue",
    icon: "payments",
    items: [
      { href: "/finance/bills", label: "Bills" },
      { href: "/finance/bill-audit", label: "Bill audit" },
      { href: "/finance/interswitch", label: "Interswitch" },
    ],
  },
  {
    label: "Reconciliation",
    icon: "rule",
    items: [
      { href: "/finance/settlements", label: "Settlements" },
      { href: "/finance/remittance", label: "9PSB remittance" },
      { href: "/finance/exceptions", label: "Exceptions" },
      { href: "/finance/ninepsb", label: "9PSB live" },
      { href: "/finance/journal", label: "Journal" },
    ],
  },
  {
    label: "Controls",
    icon: "shield",
    items: [
      { href: "/finance/adjustments", label: "Wallet adjustments" },
      { href: "/finance/fee-schedules", label: "Fee schedules" },
    ],
  },
];

export default function FinanceLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const isActive = (i: Item) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(`${i.href}/`));
  return (
    <>
      <nav aria-label="Finance audit" className="bg-white rounded-xl border border-outline-variant shadow-sm overflow-x-auto">
        <div className="flex min-w-max divide-x divide-outline-variant">
          {GROUPS.map((g) => {
            const groupActive = g.items.some(isActive);
            return (
              <div key={g.label} className={`px-3 py-2 ${groupActive ? "bg-primary-fixed/30" : ""}`}>
                <p className={`flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider mb-1 ${groupActive ? "text-primary" : "text-outline"}`}>
                  <Icon name={g.icon} className="text-[14px]" /> {g.label}
                </p>
                <div className="flex gap-1">
                  {g.items.map((i) => {
                    const active = isActive(i);
                    return (
                      <Link
                        key={i.href}
                        href={i.href}
                        aria-current={active ? "page" : undefined}
                        className={`px-2.5 py-1 rounded-md text-[13px] whitespace-nowrap transition-colors ${
                          active ? "bg-primary text-on-primary font-bold" : "text-on-surface-variant hover:bg-surface-container hover:text-primary"
                        }`}
                      >
                        {i.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </nav>
      {children}
    </>
  );
}
