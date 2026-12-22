"use client";

import { CampaignForm } from "@/components/growth/CampaignForm";
import { PageHeader } from "@/components/ui/kit";

export default function NewCampaignPage() {
  return (
    <>
      <PageHeader crumbs={["Growth Hub", "Campaigns", "New"]} title="New campaign" description="Saved as a draft. Nothing reaches customers until it's submitted and approved." />
      <CampaignForm campaign={null} />
    </>
  );
}
