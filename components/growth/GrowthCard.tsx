"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Tag, btnLink } from "@/components/ui/kit";
import { formatCount, formatMoney } from "@/lib/format";
import { getGrowthCustomer } from "@/lib/growthApi";
import { useApi } from "@/lib/useApi";

/** Growth Hub summary on a customer's profile. Shows nothing when the staff member can't read it. */
export function GrowthCard({ userId }: { userId: number }) {
  const { data: g } = useApi(() => getGrowthCustomer(userId), `growth-customer:${userId}`);
  if (!g) return null;
  const rows = [
    ["Referral code", g.referral_code ?? "None yet"],
    ["Referrals", `${formatCount(g.referrals.total)} (${formatCount(g.referrals.successful)} successful)`],
    ["Rewards earned", formatMoney(g.rewards.earned_total)],
    ["Badges", formatCount(g.badges.filter((b) => !b.revoked_at).length)],
  ];
  return (
    <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
      <div className="mb-4 flex items-center justify-between border-b border-outline-variant/30 pb-3">
        <div className="flex items-center gap-2">
          <Icon name="trending_up" className="text-secondary" />
          <h3 className="text-label-md font-bold uppercase tracking-wider text-primary">Growth Hub</h3>
          {g.profile.suspended && <Tag tone="red">Suspended</Tag>}
        </div>
        <Link href={`/growth/customers/${userId}`} className={btnLink}>Open</Link>
      </div>
      <dl className="space-y-2 text-body-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3"><dt className="text-on-surface-variant">{label}</dt><dd className="font-bold text-right">{value}</dd></div>
        ))}
      </dl>
    </div>
  );
}
