"use client";

import { useAuth } from "@/components/AuthContext";
import { GROWTH_TABS } from "@/components/growth/tabs";
import { SectionTabs } from "@/components/ui/kit";
import { useSectionAccess } from "@/lib/access";

export default function GrowthLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { ready, can } = useSectionAccess(user?.email);
  return (
    <>
      <SectionTabs tabs={ready ? GROWTH_TABS.filter((t) => can(t.section)) : []} />
      {children}
    </>
  );
}
