"use client";

import { SectionTabs, type Tab } from "@/components/ui/kit";

const TABS: Tab[] = [
  { href: "/notifications/emails", label: "Email broadcasts" },
  { href: "/notifications", label: "Quick send", exact: true },
];

export default function NotificationsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} />
      {children}
    </>
  );
}
