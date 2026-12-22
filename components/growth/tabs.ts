import type { Tab } from "@/components/ui/kit";

/** `section` is the access check (lib/access.ts) that decides whether the tab shows. */
export const GROWTH_TABS: (Tab & { section: string })[] = [
  { href: "/growth", label: "Overview", exact: true, section: "/growth/campaigns" },
  { href: "/growth/campaigns", label: "Campaigns", section: "/growth/campaigns" },
  { href: "/growth/rewards", label: "Rewards", section: "/growth/rewards" },
  { href: "/growth/referrals", label: "Referrals", section: "/growth/referrals" },
  { href: "/growth/badges", label: "Badges", section: "/growth/badges" },
  { href: "/growth/issues", label: "Customer issues", section: "/growth/issues" },
  { href: "/growth/customers", label: "Customers", section: "/growth/customers" },
  { href: "/growth/settings", label: "Settings", section: "/growth/settings" },
];
