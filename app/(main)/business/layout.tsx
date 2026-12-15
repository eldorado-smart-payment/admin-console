"use client";

import { SectionTabs, type Tab } from "@/components/ui/kit";

const TABS: Tab[] = [
  { href: "/business", label: "Overview", exact: true },
  { href: "/business/links", label: "Payment links" },
  { href: "/business/invoices", label: "Invoices" },
];

export default function BusinessLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} />
      {children}
    </>
  );
}
