"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthContext";
import { KIND_LABEL, LivemodeField, NoAccess, forbidden } from "@/components/cards/parts";
import { CARD_TABS } from "@/components/cards/tabs";
import { Icon } from "@/components/ui/Icon";
import { Alert, FilterBar, Loading, PageHeader, Panel, StatCard, btnSecondary } from "@/components/ui/kit";
import { formatCount, formatMoney } from "@/lib/format";
import { useSectionAccess } from "@/lib/access";
import { PAYMENT_KINDS, getCardOverview, getWaitlistSummary } from "@/lib/cardsApi";
import { useApi } from "@/lib/useApi";

export default function CardsOverviewPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { ready, can } = useSectionAccess(user?.email);
  const [livemode, setLivemode] = useState("");
  const overview = useApi(() => getCardOverview({ livemode }), `cards-overview:${livemode}`);
  const showWaitlist = ready && can("/cards/waitlist");
  const waitlist = useApi(() => getWaitlistSummary({}), showWaitlist ? "cards-waitlist-summary:" : null);
  const o = overview.data;
  const w = waitlist.data;
  const mode = livemode ? `&livemode=${livemode}` : "";

  // Staff without cards.view_card start on the first Cards tab they can use.
  const noOverview = forbidden(overview);
  const fallback = noOverview && ready ? CARD_TABS.find((t) => t.href !== "/cards" && can(t.section))?.href : undefined;
  useEffect(() => {
    if (fallback) router.replace(fallback);
  }, [fallback, router]);

  return (
    <>
      <PageHeader
        crumbs={["Cards"]}
        title="Virtual cards"
        description="Customers' virtual cards, the payments that create, fund and withdraw from them, and the products and prices they're offered."
        actions={
          <button className={btnSecondary} onClick={overview.reload} disabled={overview.loading}>
            <Icon name="refresh" className="text-[16px]" /> {overview.loading ? "Refreshing…" : "Refresh"}
          </button>
        }
      />
      <FilterBar>
        <LivemodeField value={livemode} onChange={setLivemode} />
      </FilterBar>

      {noOverview ? (
        <NoAccess what="The cards overview" permission="view card" />
      ) : overview.error && !o ? (
        <Alert tone="error">{overview.error}</Alert>
      ) : !o ? (
        <Loading label="Loading cards..." />
      ) : (
        <div className={`space-y-4 ${overview.loading ? "opacity-60" : ""}`}>
          {o.products_active === 0 && (
            <Alert tone="warning">
              There are no active card products, so customers can&apos;t create cards.{" "}
              <Link href="/cards/products" className="font-bold text-secondary hover:underline">Create the card products</Link>.
            </Alert>
          )}
          {o.payments.processing_over_30_minutes > 0 && (
            <Alert tone="error">
              {formatCount(o.payments.processing_over_30_minutes)} payment{o.payments.processing_over_30_minutes === 1 ? " has" : "s have"} been processing for over 30 minutes.{" "}
              <Link href={`/cards/payments?status=processing&older_than=30${mode}`} className="font-bold text-secondary hover:underline">Check the stuck payments</Link>.
            </Alert>
          )}

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <StatCard label="Cards" value={formatCount(o.cards.total)} sub={Object.entries(o.cards.by_currency ?? {}).map(([c, n]) => `${c} ${formatCount(n)}`).join(" · ")} />
            <Linked href={`/cards/list?state=active${mode}`}><StatCard label="Active" value={formatCount(o.cards.active)} tone="good" /></Linked>
            <Linked href={`/cards/list?state=frozen${mode}`}><StatCard label="Frozen" value={formatCount(o.cards.frozen)} /></Linked>
            <Linked href={`/cards/list?state=blocked${mode}`}><StatCard label="Blocked" value={formatCount(o.cards.blocked)} tone={o.cards.blocked ? "bad" : undefined} /></Linked>
            <Linked href={`/cards/list?state=deleted${mode}`}><StatCard label="Deleted" value={formatCount(o.cards.deleted)} /></Linked>
            <Linked href="/cards/cardholders"><StatCard label="Cardholders" value={formatCount(o.cardholders)} /></Linked>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Linked href={`/cards/payments?status=processing${mode}`}>
              <StatCard label="Payments processing" value={formatCount(o.payments.processing)} tone={o.payments.processing ? "warn" : undefined} />
            </Linked>
            <Linked href={`/cards/payments?status=processing&older_than=30${mode}`}>
              <StatCard label="Processing over 30 min" value={formatCount(o.payments.processing_over_30_minutes)} tone={o.payments.processing_over_30_minutes ? "bad" : "good"} />
            </Linked>
            <Linked href={`/cards/payments?status=failed${mode}`}>
              <StatCard label="Failed, last 30 days" value={formatCount(o.payments.failed_last_30_days)} tone={o.payments.failed_last_30_days ? "warn" : undefined} />
            </Linked>
            <Linked href="/cards/products">
              <StatCard label="Active card products" value={formatCount(o.products_active)} tone={o.products_active ? undefined : "bad"} />
            </Linked>
          </div>

          {w && (
            <Panel
              title="Card wait-list"
              actions={<Link href="/cards/waitlist" className="text-[12px] font-bold text-secondary hover:underline">See who&apos;s waiting</Link>}
            >
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-outline-variant">
                <WaitStat label="Waiting" value={w.total} href="/cards/waitlist" />
                <WaitStat label="Want USD" value={w.usd} href="/cards/waitlist?currency=usd" />
                <WaitStat label="Want NGN" value={w.ngn} href="/cards/waitlist?currency=ngn" />
                <WaitStat label="Left a comment" value={w.with_comment} href="/cards/waitlist?has_comment=true" />
              </div>
            </Panel>
          )}

          <Panel title="Succeeded payments, last 30 days">
            <div className="grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-outline-variant">
              {PAYMENT_KINDS.map((k) => {
                const s = o.payments.succeeded_last_30_days?.[k];
                return (
                  <Link key={k} href={`/cards/payments?kind=${k}&status=succeeded${mode}`} className="p-4 hover:bg-surface-container-low block">
                    <p className="text-[10px] text-outline uppercase tracking-wider font-bold">{KIND_LABEL[k]}</p>
                    <p className="text-headline-md font-bold text-primary tabular-nums">{formatCount(s?.count ?? 0)}</p>
                    <p className="text-[12px] text-on-surface-variant">
                      {formatMoney(s?.wallet_ngn ?? 0)} {k === "unload" ? "credited to wallets" : "taken from wallets"}
                    </p>
                  </Link>
                );
              })}
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}

function WaitStat({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <Link href={href} className="p-4 hover:bg-surface-container-low block">
      <p className="text-[10px] text-outline uppercase tracking-wider font-bold">{label}</p>
      <p className="text-headline-md font-bold text-primary tabular-nums">{formatCount(value)}</p>
    </Link>
  );
}

function Linked({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="block h-full rounded-xl hover:ring-2 hover:ring-secondary-container transition-shadow [&>*]:h-full">{children}</Link>;
}
