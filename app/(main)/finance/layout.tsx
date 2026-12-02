"use client";

import { SectionTabs, type Tab } from "@/components/ui/kit";

const TABS: Tab[] = [
  { href: "/finance", label: "Summary", exact: true },
  { href: "/finance/trend", label: "Daily trend" },
  { href: "/finance/bills", label: "Bills" },
  { href: "/finance/bill-audit", label: "Bill audit" },
  { href: "/finance/interswitch", label: "Interswitch" },
  { href: "/finance/ninepsb", label: "9PSB live" },
  { href: "/finance/adjustments", label: "Wallet adjustments" },
  { href: "/finance/journal", label: "Journal" },
  { href: "/finance/settlements", label: "Settlements" },
  { href: "/finance/exceptions", label: "Exceptions" },
  { href: "/finance/fee-schedules", label: "Fee schedules" },
];

export default function FinanceLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} />
      {children}
    </>
  );
}
