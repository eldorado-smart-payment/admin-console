"use client";

import { SectionTabs, type Tab } from "@/components/ui/kit";

const TABS: Tab[] = [
  { href: "/migrations", label: "Overview", exact: true },
  { href: "/migrations/customers", label: "Customers" },
  { href: "/migrations/migrated", label: "Migrated" },
  { href: "/migrations/runs", label: "Batch runs" },
];

export default function MigrationsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} />
      {children}
    </>
  );
}
