"use client";

import { SectionTabs, type Tab } from "@/components/ui/kit";

const TABS: Tab[] = [
  { href: "/admin", label: "Admin users", exact: true, also: ["/admin/users", "/admin/invite"] },
  { href: "/admin/roles", label: "Roles" },
  { href: "/admin/permissions", label: "Permission catalogue" },
  { href: "/admin/logs", label: "Audit log" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} />
      {children}
    </>
  );
}
