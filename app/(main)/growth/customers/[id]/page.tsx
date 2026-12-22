"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/AuthContext";
import { LinkButton, PersonLink, REFERRAL_STATUS_LABEL, ReferralTag, RewardModal, rewardColumns } from "@/components/growth/parts";
import { ReasonModal } from "@/components/support/parts";
import { Alert, DataTable, DetailGrid, Loading, NoticeBar, PageHeader, Pager, Panel, StatCard, Tag, btnDanger, btnLink, btnPrimary, type Notice } from "@/components/ui/kit";
import { useSectionAccess } from "@/lib/access";
import { formatCount, formatDateTime, formatMoney } from "@/lib/format";
import { GROWTH_REASON_MIN, REFERRAL_STATUSES, getGrowthCustomer, listRewards, suspendCustomer, unsuspendCustomer, type Reward } from "@/lib/growthApi";
import { useApi } from "@/lib/useApi";

export default function GrowthCustomerPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const { user } = useAuth();
  const { can } = useSectionAccess(user?.email);
  const customer = useApi(() => getGrowthCustomer(id), `growth-customer:${id}`);
  const [page, setPage] = useState(1);
  const rewards = useApi(() => listRewards({ user_id: id, page, page_size: 10 }), `growth-customer-rewards:${id}:${page}`);
  const [open, setOpen] = useState<Reward | null>(null);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const g = customer.data;
  if (!g) return customer.error ? <Alert tone="error">{customer.error}</Alert> : <Loading label="Loading customer..." />;

  const name = g.customer.name || `Customer ${g.customer.id}`;
  const suspended = g.profile.suspended;
  const done = (result: Notice) => {
    setAsking(false);
    setOpen(null);
    setNotice(result);
    customer.reload();
    rewards.reload();
  };

  return (
    <>
      <PageHeader
        crumbs={["Growth Hub", "Customers", name]}
        title={<span className="inline-flex items-center gap-2">{name} {suspended && <Tag tone="red">Suspended</Tag>}</span>}
        actions={
          <>
            <LinkButton href={`/users/${g.customer.id}`} icon="person">Full profile</LinkButton>
            <button className={suspended ? btnPrimary : btnDanger} onClick={() => setAsking(true)}>{suspended ? "Lift suspension" : "Suspend from Growth Hub"}</button>
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {suspended && <Alert tone="warning"><b>Suspended from the Growth Hub:</b> {g.profile.suspended_reason}</Alert>}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Rewards earned" value={formatMoney(g.rewards.earned_total)} sub={`${formatCount(g.rewards.rewards_count)} reward${g.rewards.rewards_count === 1 ? "" : "s"} in all`} />
        <StatCard label="Rewards on the way" value={formatMoney(g.rewards.pending_total)} sub="Pending or approved" />
        <StatCard label="Referrals" value={formatCount(g.referrals.total)} sub={`${formatCount(g.referrals.successful)} successful, ${formatMoney(g.referrals.earned_total)} earned`} />
        <StatCard label="Open issues" value={formatCount(g.open_issues)} tone={g.open_issues ? "warn" : undefined} sub={g.open_issues && can("/growth/issues") ? <Link className={btnLink} href={`/growth/issues?user_id=${g.customer.id}`}>See issues</Link> : undefined} />
      </section>
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <Panel title="Growth Hub profile">
          <DetailGrid
            items={[
              { label: "Referral code", value: g.referral_code ? <span className="font-mono font-bold">{g.referral_code}</span> : "None yet" },
              { label: "Campaigns joined", value: formatCount(g.participations) },
              { label: "On leaderboards", value: g.profile.leaderboard_visible ? `Shown${g.profile.display_name ? ` as "${g.profile.display_name}"` : ""}` : "Hidden" },
              { label: "May be featured publicly", value: g.profile.public_recognition ? "Yes" : "No" },
              { label: "Referred by", value: g.referred_by ? <div className="flex items-start gap-2"><PersonLink person={g.referred_by.referrer} /><ReferralTag status={g.referred_by.status} /></div> : "Nobody" },
            ]}
          />
        </Panel>
        <Panel title="Referrals made" actions={g.referrals.total > 0 && can("/growth/referrals") ? <Link className={btnLink} href={`/growth/referrals?referrer_id=${g.customer.id}`}>See all</Link> : undefined}>
          <div className="p-4 flex flex-wrap gap-x-5 gap-y-2 text-body-sm">
            {REFERRAL_STATUSES.filter((s) => g.referrals.by_status[s]).map((s) => <span key={s}>{REFERRAL_STATUS_LABEL[s]}: <b className="tabular-nums">{formatCount(g.referrals.by_status[s])}</b></span>)}
            {g.referrals.total === 0 && <span className="text-on-surface-variant">None.</span>}
          </div>
        </Panel>
      </div>
      <Panel title="Badges">
        <div className="p-4 flex flex-wrap gap-2">
          {g.badges.length === 0 && <span className="text-body-sm text-on-surface-variant">None.</span>}
          {g.badges.map((b) => (
            <span key={b.id} className={`px-3 py-1.5 rounded-lg border border-outline-variant text-body-sm ${b.revoked_at ? "opacity-60" : ""}`} title={b.revoked_at ? b.revoked_reason : b.note}>
              <b>{b.badge}</b> <span className="text-[11px] text-outline">{b.revoked_at ? `withdrawn ${formatDateTime(b.revoked_at)}` : formatDateTime(b.awarded_at)}</span>
            </span>
          ))}
        </div>
      </Panel>
      <Panel title="Rewards">
        <DataTable columns={rewardColumns.filter((c) => c.key !== "customer")} rows={rewards.data?.data ?? []} rowKey={(r) => r.id} loading={rewards.loading} error={rewards.error} empty="No rewards yet." onRowClick={setOpen} />
        <Pager meta={rewards.data} onPage={setPage} />
      </Panel>
      {open && <RewardModal reward={open} onClose={() => setOpen(null)} onDone={done} />}
      {asking && (
        <ReasonModal
          title={suspended ? `Lift ${name}'s suspension?` : `Suspend ${name} from the Growth Hub?`}
          effect={suspended
            ? "Their referral code works again and they can join and earn. Rewards that went back to review still need approving."
            : "Their referral code stops working and they can't join or earn. Approved rewards not yet credited go back to review. The rest of their account isn't affected."}
          button={suspended ? "Lift suspension" : "Suspend"}
          danger={!suspended}
          minLength={GROWTH_REASON_MIN}
          onSubmit={async (reason) => {
            if (suspended) {
              await unsuspendCustomer(id, reason);
              return `${name} can use the Growth Hub again.`;
            }
            const held = (await suspendCustomer(id, reason)).data.rewards_held;
            return `${name} was suspended from the Growth Hub.${held ? ` ${formatCount(held)} approved reward${held === 1 ? "" : "s"} went back to review.` : ""}`;
          }}
          onClose={() => setAsking(false)}
          onDone={(text) => done({ tone: "success", text })}
        />
      )}
    </>
  );
}
