"use client";

import { SectionTabs, type Tab } from "@/components/ui/kit";

const TABS: Tab[] = [
  { href: "/hubs", label: "Overview", exact: true },
  { href: "/hubs/cards", label: "Card Top-up Hub" },
  { href: "/hubs/transfers", label: "Transfers Hub (9PSB)" },
];

export default function HubsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} />
      {children}
    </>
  );
}
