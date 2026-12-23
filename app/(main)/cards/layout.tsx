"use client";

import { useAuth } from "@/components/AuthContext";
import { CARD_TABS } from "@/components/cards/tabs";
import { SectionTabs } from "@/components/ui/kit";
import { useSectionAccess } from "@/lib/access";

export default function CardsLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { ready, can } = useSectionAccess(user?.email);
  return (
    <>
      <SectionTabs tabs={ready ? CARD_TABS.filter((t) => can(t.section)) : []} />
      {children}
    </>
  );
}
