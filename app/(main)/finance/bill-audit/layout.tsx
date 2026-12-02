"use client";

import { SectionTabs, type Tab } from "@/components/ui/kit";

const TABS: Tab[] = [
  { href: "/finance/bill-audit", label: "Overview", exact: true },
  { href: "/finance/bill-audit/billers", label: "By biller" },
  { href: "/finance/bill-audit/transactions", label: "Bill payments" },
  { href: "/finance/bill-audit/exceptions", label: "Exceptions" },
  { href: "/finance/bill-audit/catalogue", label: "Biller catalogue" },
];

export default function BillAuditLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} />
      {children}
    </>
  );
}
