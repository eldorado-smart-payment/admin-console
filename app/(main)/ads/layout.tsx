"use client";

import { SectionTabs, type Tab } from "@/components/ui/kit";

const TABS: Tab[] = [
  { href: "/ads", label: "Banners", exact: true },
  { href: "/ads/categories", label: "Categories" },
  { href: "/ads/live", label: "Showing in the app" },
];

export default function AdsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} />
      {children}
    </>
  );
}
