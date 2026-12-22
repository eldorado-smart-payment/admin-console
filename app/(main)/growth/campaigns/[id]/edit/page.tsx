"use client";

import { useParams } from "next/navigation";
import { CampaignForm } from "@/components/growth/CampaignForm";
import { Alert, Loading, PageHeader } from "@/components/ui/kit";
import { getCampaign } from "@/lib/growthApi";
import { useApi } from "@/lib/useApi";

export default function EditCampaignPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const campaign = useApi(() => getCampaign(id), `growth-campaign:${id}`);
  const c = campaign.data;
  // Wait for the fresh copy: the form keeps what it opens with, and a cached one may be out of date.
  if (campaign.loading) return <Loading label="Loading campaign..." />;
  if (campaign.error || !c) return <Alert tone="error">{campaign.error ?? "Campaign not found"}</Alert>;
  return (
    <>
      <PageHeader crumbs={["Growth Hub", "Campaigns", c.name]} title={`Edit ${c.name}`} />
      {c.status === "ended" || c.status === "cancelled" ? <Alert tone="info">A finished campaign can&apos;t be changed.</Alert> : <CampaignForm campaign={c} />}
    </>
  );
}
