"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { CampaignActionModal, LeaderboardPanel, ParticipantsPanel, ReportPanel, RulesPanel } from "@/components/growth/campaign";
import { BudgetBar, CampaignTag, KIND_LABEL, LinkButton, useWrite } from "@/components/growth/parts";
import { confirmDelete } from "@/components/support/parts";
import { Alert, DetailGrid, Loading, NoticeBar, PageHeader, Panel, btnDanger, btnLink, btnPrimary, btnSecondary, type Notice } from "@/components/ui/kit";
import { formatCount, formatDateTime, labelize } from "@/lib/format";
import { campaignActions, deleteCampaign, getCampaign, type CampaignAction } from "@/lib/growthApi";
import { useApi } from "@/lib/useApi";

const ACTION_BUTTON: Record<CampaignAction, { label: string; cls: string }> = {
  finalize: { label: "Finalise results", cls: btnPrimary },
  submit: { label: "Submit for approval", cls: btnPrimary },
  approve: { label: "Approve", cls: btnPrimary },
  resume: { label: "Resume", cls: btnPrimary },
  reject: { label: "Send back", cls: btnSecondary },
  pause: { label: "Pause", cls: btnSecondary },
  end: { label: "End early", cls: btnSecondary },
  cancel: { label: "Cancel campaign", cls: btnDanger },
};

export default function CampaignPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const [now] = useState(() => Date.now());
  const campaign = useApi(() => getCampaign(id), `growth-campaign:${id}`);
  const [action, setAction] = useState<CampaignAction | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  // Bumped after a write so the report, standings and participants load again.
  const [tick, setTick] = useState(0);
  const { busy, error, run } = useWrite();
  const c = campaign.data;

  if (!c) return campaign.error ? <Alert tone="error">{campaign.error}</Alert> : <Loading label="Loading campaign..." />;

  const changed = (text: string) => {
    setNotice({ tone: "success", text });
    campaign.reload();
    setTick((t) => t + 1);
  };
  const remove = async () => {
    if (!confirmDelete(`the draft "${c.name}"`)) return;
    if (await run(() => deleteCampaign(c.id), "Couldn't delete the campaign")) router.push("/growth/campaigns");
  };
  const open = c.status !== "ended" && c.status !== "cancelled";

  return (
    <>
      <PageHeader
        crumbs={["Growth Hub", "Campaigns", c.name]}
        title={<span className="inline-flex flex-wrap items-center gap-2">{c.name} <CampaignTag campaign={c} now={now} /></span>}
        description={`${KIND_LABEL[c.kind] ?? c.kind} · ${labelize(c.category)}`}
        actions={
          <>
            {open && <LinkButton href={`/growth/campaigns/${c.id}/edit`} icon="edit">Edit</LinkButton>}
            {campaignActions(c, now).map((a) => (
              <button key={a} className={ACTION_BUTTON[a].cls} onClick={() => setAction(a)}>{ACTION_BUTTON[a].label}</button>
            ))}
            {c.status === "draft" && <button className={btnLink} onClick={remove} disabled={busy}>Delete draft</button>}
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {error && <Alert tone="error">{error}</Alert>}
      {campaign.error && <Alert tone="error">{campaign.error}</Alert>}
      {c.status === "draft" && c.review_note && <Alert tone="warning"><b>Sent back:</b> {c.review_note}</Alert>}
      {(c.status === "paused" || c.status === "cancelled") && c.status_reason && <Alert tone="info"><b>{labelize(c.status)}:</b> {c.status_reason}</Alert>}
      {c.status === "paused" && <Alert tone="info">Customers earn nothing while this is paused.</Alert>}

      {c.status !== "draft" && c.status !== "pending_approval" && <ReportPanel campaign={c} tick={tick} />}
      {c.kind === "leaderboard" && c.status !== "draft" && c.status !== "pending_approval" && <LeaderboardPanel campaign={c} tick={tick} onChanged={changed} />}

      <Panel title="Details">
        <DetailGrid
          items={[
            { label: "Objective", value: c.objective },
            { label: "Starts", value: formatDateTime(c.starts_at) },
            { label: "Ends", value: formatDateTime(c.ends_at) },
            { label: "Budget", value: <BudgetBar budget={c.budget} committed={c.committed} /> },
            { label: "Most participants", value: c.max_participants === null ? "No limit" : formatCount(c.max_participants) },
            { label: "Taking part", value: c.requires_opt_in ? "Customers must join" : "Automatic for everyone eligible" },
            { label: "Rewards", value: c.auto_approve_rewards ? "Approved automatically unless flagged" : "Every reward is reviewed by staff" },
            { label: "Held before crediting", value: `${c.settlement_days} day${c.settlement_days === 1 ? "" : "s"}` },
            { label: "Department", value: c.owner_department || null },
            { label: "Created by", value: c.created_by?.name },
            { label: "Submitted", value: formatDateTime(c.submitted_at) },
            { label: "Approved by", value: c.approved_by ? `${c.approved_by.name}, ${formatDateTime(c.approved_at)}` : null },
            ...(c.status === "ended" && c.status_reason ? [{ label: "Last status note", value: c.status_reason }] : []),
            ...(c.status !== "draft" && c.review_note ? [{ label: "Review note", value: c.review_note }] : []),
          ]}
        />
        {(c.description || c.terms) && (
          <div className="px-4 pb-4 grid gap-4 md:grid-cols-2 text-body-sm whitespace-pre-wrap">
            {c.description && <div><p className="text-[10px] font-bold text-outline uppercase">Description</p>{c.description}</div>}
            {c.terms && <div><p className="text-[10px] font-bold text-outline uppercase">Terms</p>{c.terms}</div>}
          </div>
        )}
      </Panel>
      <RulesPanel campaign={c} />
      {c.status !== "draft" && c.status !== "pending_approval" && (
        <>
          <ParticipantsPanel campaignId={c.id} tick={tick} onChanged={changed} />
          <p className="flex gap-4 text-body-sm">
            <Link className={btnLink} href={`/growth/rewards?campaign_id=${c.id}`}>This campaign&apos;s rewards</Link>
            {c.kind === "referral" && <Link className={btnLink} href={`/growth/referrals?campaign_id=${c.id}`}>This programme&apos;s referrals</Link>}
            <Link className={btnLink} href={`/growth/issues?campaign_id=${c.id}`}>Customer issues</Link>
          </p>
        </>
      )}

      {action && (
        <CampaignActionModal
          campaign={c}
          action={action}
          onClose={() => setAction(null)}
          onDone={(text) => {
            setAction(null);
            changed(text);
          }}
        />
      )}
    </>
  );
}
