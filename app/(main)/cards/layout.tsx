"use client";

import { SectionTabs, type Tab } from "@/components/ui/kit";

const TABS: Tab[] = [
  { href: "/cards", label: "Overview", exact: true },
  { href: "/cards/list", label: "Cards" },
  { href: "/cards/payments", label: "Payments" },
  { href: "/cards/cardholders", label: "Cardholders" },
  { href: "/cards/products", label: "Card products" },
  { href: "/cards/settings", label: "Pricing settings" },
];

export default function CardsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SectionTabs tabs={TABS} />
      {children}
    </>
  );
}
