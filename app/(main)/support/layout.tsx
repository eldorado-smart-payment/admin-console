"use client";

import { SectionTabs, type Tab } from "@/components/ui/kit";

const TABS: Tab[] = [
  { href: "/support", label: "Contact messages", exact: true },
  { href: "/support/faqs", label: "FAQs" },
  { href: "/support/announcements", label: "Website announcements" },
  { href: "/support/email-templates", label: "Email templates" },
];

export default function SupportLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} />
      {children}
    </>
  );
}
