"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/components/AuthContext";
import {
  AttentionCard, EmptyRow, KpiCard, SectionTitle, SkeletonRows, greeting, localDay, td, th, timeAgo,
} from "@/components/dashboard/parts";
import { Icon } from "@/components/ui/Icon";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { btnSecondary } from "@/components/ui/kit";
import { API_BASE, apiClient, fetchTransactions, type HealthStatus, type StaffWebhook, type TransactionEntry } from "@/lib/api";
import { useSectionAccess } from "@/lib/access";
import { getCardOverview } from "@/lib/cardsApi";
import { NAV_ITEMS } from "@/lib/constants";
import { getGrowthOverview } from "@/lib/growthApi";
import { formatCount, formatMoney, toNumber } from "@/lib/format";
import { getFinanceSummary, listLockedAccounts, listProviders } from "@/lib/staffApi";
import { listContactMessages } from "@/lib/supportApi";
import { useApi } from "@/lib/useApi";

type KycRow = {
  id: number;
  user: string;
  updated_at?: string;
  tier_1_verified?: boolean;
  tier_2_verified?: boolean;
  tier_3_verified?: boolean;
};

/** A failing check can come back as a 503 that still carries the per-service report, so read the body either way. */
async function getHealth(): Promise<HealthStatus> {
  const res = await fetch(`${API_BASE}/health/health/`);
  const body = await res.json().catch(() => null);
  if (body && typeof body === "object" && body.services) return body as HealthStatus;
  throw new Error((body && (body.message as string)) || `Request failed (${res.status})`);
}
const getKyc = async () => {
  const res = await apiClient("/user-kyc-management/?page_size=5", { method: "GET" });
  return ((res?.data ?? res?.results ?? []) as KycRow[]).slice(0, 5);
};
const getWebhooks = async () => {
  const res = await apiClient("/webhooks/?page_size=5", { method: "GET" });
  return ((res?.data ?? []) as StaffWebhook[]).slice(0, 5);
};

function kycTier(k: KycRow) {
  if (k.tier_1_verified && k.tier_2_verified && k.tier_3_verified) return "Tier 3";
  if (k.tier_1_verified && k.tier_2_verified) return "Tier 2";
  if (k.tier_1_verified) return "Tier 1";
  return "Not verified";
}

function counterparty(tx: TransactionEntry) {
  if (tx.type === "credit" && tx.sender) return tx.sender.name;
  return tx.receiver_name || tx.receiver?.name || tx.sender?.name || "Unknown";
}

type Badge = Parameters<typeof StatusBadge>[0]["status"];

export default function DashboardPage() {
  const { user } = useAuth();
  const { ready, can } = useSectionAccess(user?.email);
  // Fixed for the life of the page so render stays pure; Refresh re-reads the data, not the clock.
  const [now] = useState(() => Date.now());
  const today = localDay(0, new Date(now));
  const yesterday = localDay(1, new Date(now));

  /** Ask only once we know the section is open to this user. */
  const ok = (section: string) => ready && can(section);
  const on = {
    fin: ok("/finance"),
    tx: ok("/transactions"),
    kyc: ok("/kyc"),
    hooks: ok("/webhooks"),
    support: ok("/support"),
    prov: ok("/providers"),
    tiers: ok("/tiers"),
    cards: ok("/cards/list"),
    growth: ok("/growth/campaigns"),
  };

  const todaySum = useApi(() => getFinanceSummary({ from: today, to: today }), on.fin ? `dash:fin:${today}` : null);
  const ydaySum = useApi(() => getFinanceSummary({ from: yesterday, to: yesterday }), on.fin ? `dash:fin:${yesterday}` : null);
  const health = useApi(getHealth, "dash:health");
  const txs = useApi(() => fetchTransactions(1, 6), on.tx ? "dash:tx" : null);
  const kyc = useApi(getKyc, on.kyc ? "dash:kyc" : null);
  const hooks = useApi(getWebhooks, on.hooks ? "dash:hooks" : null);
  const contacts = useApi(() => listContactMessages({ status: "new", page_size: 1 }), on.support ? "dash:contacts" : null);
  const providers = useApi(() => listProviders(), on.prov ? "dash:providers" : null);
  const locked = useApi(() => listLockedAccounts({ page_size: 1 }), on.tiers ? "dash:locked" : null);
  const cards = useApi(() => getCardOverview(), on.cards ? "dash:cards" : null);
  const growth = useApi(() => getGrowthOverview(), on.growth ? "dash:growth" : null);

  const all = [todaySum, ydaySum, health, txs, kyc, hooks, contacts, providers, locked, cards, growth];
  const refreshing = all.some((q) => q.loading);
  const refresh = () => all.forEach((q) => q.reload());

  const t = todaySum.data?.totals;
  const y = ydaySum.data?.totals;
  const showFinance = ready && can("/finance") && !(todaySum.error && !t);

  const healthData = health.data && health.data.services ? health.data : null;
  const servicesDown = healthData
    ? Object.entries(healthData.services).filter(([, s]) => s.status !== "up").map(([n]) => n)
    : [];
  const providerErrors = providers.data?.alerts.filter((a) => a.level === "error") ?? [];
  const providerWarnings = providers.data?.alerts.filter((a) => a.level === "warning") ?? [];
  const stuckCards = cards.data?.payments.processing_over_30_minutes ?? 0;
  const unsettled = toNumber(t?.unsettled_count) ?? 0;
  const pending = toNumber(t?.pending_count) ?? 0;

  const g = growth.data;
  const growthWaiting = g ? g.campaigns.awaiting_approval + g.rewards.awaiting_review + g.rewards.failed_settlements + g.open_issues : 0;

  const shortcuts = NAV_ITEMS.filter((i) => i.href !== "/dashboard" && ready && can(i.href));

  return (
    <div className="space-y-6">
      {/* ── Greeting ─────────────────────────────────────────────── */}
      <section className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 pt-2">
        <div>
          <p className="text-[11px] uppercase tracking-widest font-bold text-outline">
            {new Date(now).toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </p>
          <h2 className="text-headline-lg text-primary">
            {greeting(new Date(now).getHours())}{user?.first_name ? `, ${user.first_name}` : ""}
          </h2>
          <p className="text-body-md text-on-surface-variant">Here&apos;s what needs you today and how the platform is doing.</p>
        </div>
        <button onClick={refresh} disabled={refreshing} className={btnSecondary}>
          <Icon name="refresh" className={`text-[18px] ${refreshing ? "animate-spin" : ""}`} />
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </section>

      {/* ── Needs attention ──────────────────────────────────────── */}
      <section>
        <SectionTitle>Needs attention</SectionTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          <AttentionCard
            href="#services"
            icon="monitor_heart"
            label="Services down"
            loading={!healthData && !health.error}
            value={health.error && !healthData ? "?" : servicesDown.length}
            tone={health.error && !healthData ? "warn" : servicesDown.length ? "bad" : "good"}
            hint={health.error && !healthData ? "Couldn't check health" : servicesDown.length ? servicesDown.join(", ") : "All services up"}
          />
          {ready && can("/providers") && !providers.error && (
            <AttentionCard
              href="/providers"
              icon="lan"
              label="Provider alerts"
              loading={!providers.data}
              value={providerErrors.length + providerWarnings.length}
              tone={providerErrors.length ? "bad" : providerWarnings.length ? "warn" : "good"}
              hint={providerErrors[0]?.message ?? providerWarnings[0]?.message ?? "No alerts"}
            />
          )}
          {showFinance && (
            <AttentionCard
              href="/finance"
              icon="pending_actions"
              label="Unsettled today"
              loading={!t}
              value={formatCount(unsettled)}
              tone={unsettled ? "warn" : "good"}
              hint={unsettled ? `${formatMoney(t?.unsettled_amount)} · ${formatCount(pending)} pending` : `${formatCount(pending)} pending`}
            />
          )}
          {ready && can("/support") && !contacts.error && (
            <AttentionCard
              href="/support"
              icon="mark_email_unread"
              label="New support messages"
              loading={!contacts.data}
              value={formatCount(contacts.data?.count)}
              tone={contacts.data?.count ? "warn" : "good"}
              hint={contacts.data?.count ? "Waiting for a first reply" : "Inbox clear"}
            />
          )}
          {ready && can("/cards/list") && !cards.error && (
            <AttentionCard
              href="/cards"
              icon="hourglass_top"
              label="Card payments stuck"
              loading={!cards.data}
              value={formatCount(stuckCards)}
              tone={stuckCards ? "bad" : "good"}
              hint={stuckCards ? "Processing for over 30 minutes" : `${formatCount(cards.data?.payments.failed_last_30_days)} failed in 30 days`}
            />
          )}
          {on.growth && !growth.error && (
            <AttentionCard
              href="/growth"
              icon="trending_up"
              label="Growth Hub to do"
              loading={!g}
              value={formatCount(growthWaiting)}
              tone={g?.rewards.failed_settlements ? "bad" : growthWaiting ? "warn" : "good"}
              hint={g && growthWaiting ? `Campaigns: ${formatCount(g.campaigns.awaiting_approval)} · Rewards: ${formatCount(g.rewards.awaiting_review + g.rewards.failed_settlements)} · Issues: ${formatCount(g.open_issues)}` : "Nothing waiting"}
            />
          )}
          {ready && can("/tiers") && !locked.error && (
            <AttentionCard
              href="/tiers"
              icon="lock_person"
              label="Accounts at balance cap"
              loading={!locked.data}
              value={formatCount(locked.data?.count)}
              tone={locked.data?.count ? "warn" : "good"}
              hint={locked.data?.count ? "Can't receive money until upgraded" : "None locked"}
            />
          )}
        </div>
      </section>

      {/* ── Today ────────────────────────────────────────────────── */}
      {showFinance && (
        <section>
          <SectionTitle action={<Link href="/finance" className="text-secondary font-bold text-label-md hover:underline">Finance audit</Link>}>
            Today so far
          </SectionTitle>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <KpiCard label="Inflow" icon="south_west" accent="bg-green-600" loading={!t} value={formatMoney(t?.inflow)} yesterday={y && formatMoney(y.inflow)} />
            <KpiCard label="Outflow" icon="north_east" accent="bg-error" loading={!t} value={formatMoney(t?.outflow)} yesterday={y && formatMoney(y.outflow)} />
            <KpiCard label="Transactions" icon="receipt_long" accent="bg-primary" loading={!t} value={formatCount(t?.count)} yesterday={y && formatCount(y.count)} />
            <KpiCard label="Revenue" icon="payments" accent="bg-secondary" loading={!t} value={formatMoney(t?.revenue)} yesterday={y && formatMoney(y.revenue)} />
          </div>
        </section>
      )}

      {/* ── Activity ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-12 gap-4">
        {ready && can("/transactions") && (
          <Card
            className="col-span-12 xl:col-span-8"
            title="Recent transactions"
            action={<Link href="/transactions" className="text-secondary font-bold text-label-md hover:underline">View all</Link>}
          >
            <table className="w-full text-left">
              <thead className="bg-surface-container-low">
                <tr>
                  <th className={th}>Customer / reference</th>
                  <th className={`${th} hidden sm:table-cell`}>When</th>
                  <th className={th}>Status</th>
                  <th className={`${th} text-right`}>Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {!txs.data && !txs.error ? (
                  <SkeletonRows cols={4} />
                ) : txs.error && !txs.data ? (
                  <EmptyRow cols={4}>Couldn&apos;t load transactions: {txs.error}</EmptyRow>
                ) : !txs.data?.data?.data?.length ? (
                  <EmptyRow cols={4}>No transactions yet.</EmptyRow>
                ) : (
                  txs.data.data.data.map((tx) => (
                    <tr key={tx.transaction_id} className="hover:bg-surface-container-low transition-colors">
                      <td className={td}>
                        <Link href={`/transactions/${encodeURIComponent(tx.transaction_id)}`} className="block min-w-0">
                          <span className="block font-bold text-primary truncate">{counterparty(tx)}</span>
                          <span className="block text-[11px] text-on-surface-variant font-mono truncate">{tx.transaction_id}</span>
                        </Link>
                      </td>
                      <td className={`${td} text-on-surface-variant whitespace-nowrap hidden sm:table-cell`}>{timeAgo(tx.timestamp, now)}</td>
                      <td className={td}><StatusBadge status={tx.status as Badge} /></td>
                      <td className={`${td} text-right font-bold tabular-nums whitespace-nowrap ${
                        tx.status === "reversed" ? "text-on-surface" : tx.type === "credit" ? "text-green-700" : "text-error"
                      }`}>
                        {tx.type === "credit" ? "+" : "−"}{formatMoney(Math.abs(tx.amount))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        )}

        <Card id="services" className={`col-span-12 ${ready && can("/transactions") ? "xl:col-span-4" : ""}`} title="Services health"
          action={healthData && (
            <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full uppercase ${
              healthData.overall_status === "up" ? "bg-[#E8F5E9] text-[#2E7D32]" : "bg-[#FFF3E0] text-[#EF6C00]"
            }`}>{healthData.overall_status}</span>
          )}
        >
          {!healthData ? (
            <p className="p-4 text-body-sm text-on-surface-variant">
              {health.error ? `Couldn't check services: ${health.error}` : "Checking services…"}
            </p>
          ) : (
            <ul className="divide-y divide-outline-variant">
              {[["app", healthData.app] as const, ...Object.entries(healthData.services)].map(([name, svc]) => (
                <li key={name} className="flex items-start gap-3 px-4 py-3">
                  <span className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${svc?.status === "up" ? "bg-[#2E7D32]" : "bg-error animate-pulse"}`} />
                  <span className="min-w-0">
                    <span className="block text-body-sm font-bold text-primary capitalize">{name}</span>
                    <span className="block text-[11px] text-on-surface-variant break-words">{svc?.message}</span>
                  </span>
                </li>
              ))}
              {healthData.errors && Object.entries(healthData.errors).map(([k, msg]) => (
                <li key={k} className="px-4 py-2 text-[11px] text-error font-mono break-words">{k}: {msg}</li>
              ))}
            </ul>
          )}
        </Card>

        {ready && can("/kyc") && (
          <Card
            className={`col-span-12 ${can("/webhooks") ? "lg:col-span-6" : ""}`}
            title="Latest KYC submissions"
            action={<Link href="/kyc" className="text-secondary font-bold text-label-md hover:underline">Open queue</Link>}
          >
            <table className="w-full text-left">
              <thead className="bg-surface-container-low">
                <tr><th className={th}>Customer</th><th className={th}>Tier</th><th className={`${th} text-right`}>Updated</th></tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {!kyc.data && !kyc.error ? (
                  <SkeletonRows cols={3} />
                ) : kyc.error && !kyc.data ? (
                  <EmptyRow cols={3}>Couldn&apos;t load submissions: {kyc.error}</EmptyRow>
                ) : !kyc.data?.length ? (
                  <EmptyRow cols={3}>No submissions waiting.</EmptyRow>
                ) : (
                  kyc.data.map((k) => (
                    <tr key={k.id} className="hover:bg-surface-container-low transition-colors">
                      <td className={td}><Link href={`/kyc/${k.id}`} className="font-bold text-primary hover:text-secondary">{k.user}</Link></td>
                      <td className={`${td} text-on-surface-variant`}>{kycTier(k)}</td>
                      <td className={`${td} text-right text-on-surface-variant whitespace-nowrap`}>{timeAgo(k.updated_at, now)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        )}

        {ready && can("/webhooks") && (
          <Card
            className={`col-span-12 ${can("/kyc") ? "lg:col-span-6" : ""}`}
            title="Latest webhooks"
            action={<Link href="/webhooks" className="text-secondary font-bold text-label-md hover:underline">View all</Link>}
          >
            <table className="w-full text-left">
              <thead className="bg-surface-container-low">
                <tr><th className={th}>Event</th><th className={th}>Status</th><th className={`${th} text-right`}>Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {!hooks.data && !hooks.error ? (
                  <SkeletonRows cols={3} />
                ) : hooks.error && !hooks.data ? (
                  <EmptyRow cols={3}>Couldn&apos;t load webhooks: {hooks.error}</EmptyRow>
                ) : !hooks.data?.length ? (
                  <EmptyRow cols={3}>No webhooks received yet.</EmptyRow>
                ) : (
                  hooks.data.map((w) => (
                    <tr key={w.id} className="hover:bg-surface-container-low transition-colors">
                      <td className={td}>
                        <Link href={`/webhooks/${w.id}`} className="block min-w-0">
                          <span className="block font-bold text-primary truncate">{w.event}</span>
                          <span className="block text-[11px] text-on-surface-variant truncate">{w.user} · {timeAgo(w.created_at, now)}</span>
                        </Link>
                      </td>
                      <td className={td}><StatusBadge status={w.status as Badge} /></td>
                      <td className={`${td} text-right tabular-nums whitespace-nowrap text-on-surface-variant`}>{formatMoney(w.amount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      {/* ── Shortcuts ────────────────────────────────────────────── */}
      {shortcuts.length > 0 && (
        <section>
          <SectionTitle>Your sections</SectionTitle>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
            {shortcuts.map((s) => (
              <Link
                key={s.href}
                href={s.href}
                className="flex items-center gap-2 rounded-xl border border-outline-variant bg-white px-3 py-3 hover:border-secondary hover:shadow-sm transition-all"
              >
                <Icon name={s.icon} className="text-secondary text-[20px]" />
                <span className="text-body-sm font-bold text-primary truncate">{s.label}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Card({ title, action, children, className = "", id }: {
  title: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`bg-white rounded-xl border border-outline-variant shadow-sm overflow-hidden flex flex-col scroll-mt-24 ${className}`}>
      <div className="px-4 py-3 border-b border-outline-variant flex items-center justify-between gap-2">
        <h3 className="text-body-lg font-bold text-primary">{title}</h3>
        {action}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}
