import type { Tab } from "@/components/ui/kit";

/** `section` is the access check (lib/access.ts) that decides whether the tab shows. */
export const CARD_TABS: (Tab & { section: string })[] = [
  { href: "/cards", label: "Overview", exact: true, section: "/cards/list" },
  { href: "/cards/list", label: "Cards", section: "/cards/list" },
  { href: "/cards/payments", label: "Payments", section: "/cards/payments" },
  { href: "/cards/cardholders", label: "Cardholders", section: "/cards/cardholders" },
  { href: "/cards/products", label: "Card products", section: "/cards/products" },
  { href: "/cards/settings", label: "Pricing settings", section: "/cards/settings" },
  { href: "/cards/waitlist", label: "Wait-list", section: "/cards/waitlist" },
];
