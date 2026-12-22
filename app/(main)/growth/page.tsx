"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/components/AuthContext";
import { RankBars, countFormat } from "@/components/finance/charts";
import { DateRangeFields } from "@/components/finance/Report";
import { BudgetBar, KIND_LABEL, REFERRAL_STATUS_LABEL, REWARD_KIND_LABEL } from "@/components/growth/parts";
import { GROWTH_TABS } from "@/components/growth/tabs";
import { Alert, DataTable, FilterBar, Loading, PageHeader, Panel, StatCard, btnLink, type Column } from "@/components/ui/kit";
import { useSectionAccess } from "@/lib/access";
import { formatCount, formatDateTime, formatMoney, formatPercent, labelize, toNumber } from "@/lib/format";
import { REFERRAL_STATUSES, REWARD_STATUSES, getGrowthOverview, type CampaignKind, type GrowthOverview } from "@/lib/growthApi";
import { useApi, useFilters } from "@/lib/useApi";

const liveColumns: Column<GrowthOverview["campaigns"]["live"][number]>[] = [
  { key: "name", header: "Campaign", render: (c) => <Link href={`/growth/campaigns/${c.id}`} className="font-bold text-secondary hover:underline">{c.name}</Link> },
  { key: "kind", header: "Type", render: (c) => KIND_LABEL[c.kind as CampaignKind] ?? c.kind },
  { key: "ends_at", header: "Ends", className: "whitespace-nowrap", render: (c) => formatDateTime(c.ends_at) },
  { key: "budget", header: "Budget committed", render: (c) => <BudgetBar budget={c.budget} committed={c.committed} /> },
];

function TodoCard({ href, label, value, sub, bad }: { href: string; label: string; value: number; sub: string; bad?: boolean }) {
  return (
    <Link href={href} className="block hover:opacity-80 transition-opacity">
      <StatCard label={label} value={formatCount(value)} sub={sub} tone={value === 0 ? "good" : bad ? "bad" : "warn"} />
    </Link>
  );
}

export default function GrowthOverviewPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { ready, can } = useSectionAccess(user?.email);
  const allowed = ready && can("/growth/campaigns");
  // Staff without the overview's permission start on the first tab they can use.
  const fallback = ready && !allowed ? GROWTH_TABS.find((t) => can(t.section))?.href : undefined;
  useEffect(() => {
    if (fallback) router.replace(fallback);
  }, [fallback, router]);

  const { filters, set, reset } = useFilters({ start_date: "", end_date: "" });
  const overview = useApi(() => getGrowthOverview(filters), allowed ? `growth-overview:${JSON.stringify(filters)}` : null);
  const o = overview.data;

  return (
    <>
      <PageHeader crumbs={["Growth Hub", "Overview"]} title="Growth Hub" description="Referrals, cashback campaigns, challenges, leaderboards and badges." />
      {overview.error && <Alert tone="error">{overview.error}</Alert>}
      {!o ? (
        !overview.error && <Loading label="Loading the Growth Hub..." />
      ) : (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <TodoCard href="/growth/campaigns?status=pending_approval" label="Campaigns to approve" value={o.campaigns.awaiting_approval} sub="Submitted and waiting" />
            <TodoCard href="/growth/rewards?view=review" label="Rewards to review" value={o.rewards.awaiting_review} sub="Not paid until approved" />
            <TodoCard href="/growth/rewards?view=failed" label="Crediting failed" value={o.rewards.failed_settlements} sub="Approved but not paid" bad />
            <TodoCard href="/growth/issues" label="Open customer issues" value={o.open_issues} sub="Open or in review" />
          </section>

          <Panel title="Live campaigns" actions={<Link href="/growth/campaigns" className={btnLink}>All campaigns</Link>}>
            <DataTable columns={liveColumns} rows={o.campaigns.live} rowKey={(c) => c.id} empty="No campaign is live right now." />
          </Panel>

          <FilterBar onReset={reset}>
            <DateRangeFields from={filters.start_date} to={filters.end_date} onChange={(k, v) => set(k === "from" ? "start_date" : "end_date", v)} />
            <p className="text-[12px] text-on-surface-variant pb-2">Applies to the figures below. Blank means all time.</p>
          </FilterBar>

          <section className={`grid grid-cols-2 lg:grid-cols-4 gap-3 ${overview.loading ? "opacity-60" : ""}`}>
            <StatCard label="Referrals" value={formatCount(o.referrals.total)} sub={`${formatCount(o.referrals.successful)} successful`} />
            <StatCard label="Referral conversion" value={formatPercent(o.referrals.conversion_pct)} sub={`${formatPercent(o.referrals.kyc_completion_pct)} completed KYC`} />
            <StatCard label="Cost per successful referral" value={formatMoney(o.referrals.cost_per_successful)} />
            <StatCard label="Flagged referrals" value={formatCount(o.referrals.flagged)} tone={o.referrals.flagged ? "warn" : undefined} />
            <StatCard label="Campaign participants" value={formatCount(o.participants)} />
            <StatCard label="Challenges completed" value={formatCount(o.challenges_completed)} />
            <StatCard label="Badges awarded" value={formatCount(o.badges_awarded)} />
            <StatCard label="Lost to reversals" value={formatMoney(o.rewards.unrecovered_total)} sub="Spent before we could take it back" tone={toNumber(o.rewards.unrecovered_total) ? "bad" : undefined} />
          </section>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Referrals by status">
              <RankBars format={countFormat} items={REFERRAL_STATUSES.filter((s) => o.referrals.by_status[s]).map((s) => ({ label: REFERRAL_STATUS_LABEL[s], value: o.referrals.by_status[s] }))} />
            </Panel>
            <RewardBreakdown title="Rewards by status" rows={REWARD_STATUSES.filter((s) => o.rewards.by_status[s]).map((s) => ({ label: labelize(s.toLowerCase()), ...o.rewards.by_status[s] }))} />
            <RewardBreakdown title="Paid out by type" rows={Object.entries(o.rewards.paid_by_kind).map(([k, v]) => ({ label: REWARD_KIND_LABEL[k] ?? labelize(k), ...v }))} />
          </div>
          {o.suspended_customers > 0 && (
            <p className="text-[12px] text-on-surface-variant">{formatCount(o.suspended_customers)} customer{o.suspended_customers === 1 ? " is" : "s are"} suspended from the Growth Hub.</p>
          )}
        </>
      )}
    </>
  );
}

function RewardBreakdown({ title, rows }: { title: string; rows: { label: string; count: number; amount: unknown }[] }) {
  return (
    <Panel title={title}>
      <RankBars items={rows.map((r) => ({ label: r.label, value: toNumber(r.amount) ?? 0, sub: `${formatCount(r.count)} reward${r.count === 1 ? "" : "s"}` }))} />
    </Panel>
  );
}
