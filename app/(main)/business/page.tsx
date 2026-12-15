"use client";

import Link from "next/link";
import { NoAccess, forbidden } from "@/components/business/parts";
import { Alert, Loading, PageHeader, Panel, StatCard } from "@/components/ui/kit";
import { formatCount, formatMoney, formatPercent } from "@/lib/format";
import { invoices, paymentLinks } from "@/lib/businessApi";
import { useApi } from "@/lib/useApi";

/** Both areas at a glance, all time, with what needs a look. */
export default function BusinessOverviewPage() {
  const links = useApi(() => paymentLinks.metrics({}), "biz-link-metrics:overview");
  const invs = useApi(() => invoices.metrics({}), "biz-invoice-metrics:overview");
  const l = links.data;
  const i = invs.data;

  return (
    <>
      <PageHeader
        crumbs={["Payment links & invoices"]}
        title="Payment links & invoices"
        description="Customers' payment links and invoices. Find any of them, switch them off or on, delete and restore them, and see how the features are used."
      />

      {i && (i.counts.overdue > 0 || i.counts.inactive_unpaid > 0) && (
        <Alert tone="warning">
          {i.counts.overdue > 0 && (
            <>
              <Link href="/business/invoices?state=overdue" className="font-bold text-secondary hover:underline">{formatCount(i.counts.overdue)} invoices are overdue</Link>
              {" "}({formatMoney(i.amounts.overdue)}).{" "}
            </>
          )}
          {i.counts.inactive_unpaid > 0 && (
            <Link href="/business/invoices?state=inactive" className="font-bold text-secondary hover:underline">
              {formatCount(i.counts.inactive_unpaid)} unpaid invoice{i.counts.inactive_unpaid === 1 ? " is" : "s are"} switched off.
            </Link>
          )}
        </Alert>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Payment links" actions={<Link href="/business/links/metrics" className="text-[12px] font-bold text-secondary hover:underline">All metrics</Link>}>
          {forbidden(links.error) ? (
            <div className="p-4"><NoAccess what="Payment links" permission="view payment link" /></div>
          ) : links.error && !l ? (
            <div className="p-4"><Alert tone="error">{links.error}</Alert></div>
          ) : !l ? (
            <Loading label="Loading payment links..." />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4">
              <Linked href="/business/links"><StatCard label="Links" value={formatCount(l.counts.total)} sub={`${formatCount(l.counts.fixed_amount)} fixed · ${formatCount(l.counts.open_amount)} open amount`} /></Linked>
              <Linked href="/business/links?state=active"><StatCard label="Active" value={formatCount(l.counts.active)} tone="good" /></Linked>
              <Linked href="/business/links?state=inactive"><StatCard label="Switched off" value={formatCount(l.counts.inactive)} /></Linked>
              <StatCard label="Pay page views" value={formatCount(l.views.total)} sub={`${formatCount(l.views.links_never_viewed)} links never opened`} />
              <StatCard label="Customers using links" value={formatCount(l.customers.using_feature)} />
              <Linked href="/business/links?deleted=true"><StatCard label="Deleted" value={formatCount(l.counts.deleted)} /></Linked>
            </div>
          )}
        </Panel>

        <Panel title="Invoices" actions={<Link href="/business/invoices/metrics" className="text-[12px] font-bold text-secondary hover:underline">All metrics</Link>}>
          {forbidden(invs.error) ? (
            <div className="p-4"><NoAccess what="Invoices" permission="view invoice" /></div>
          ) : invs.error && !i ? (
            <div className="p-4"><Alert tone="error">{invs.error}</Alert></div>
          ) : !i ? (
            <Loading label="Loading invoices..." />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4">
              <Linked href="/business/invoices"><StatCard label="Invoices" value={formatCount(i.counts.total)} sub={`${formatMoney(i.amounts.invoiced)} invoiced`} /></Linked>
              <Linked href="/business/invoices?state=paid"><StatCard label="Paid" value={formatCount(i.counts.paid)} sub={formatMoney(i.amounts.paid)} tone="good" /></Linked>
              <Linked href="/business/invoices?state=unpaid"><StatCard label="Outstanding" value={formatMoney(i.amounts.outstanding)} sub={`${formatCount(i.counts.unpaid)} unpaid`} /></Linked>
              <Linked href="/business/invoices?state=overdue"><StatCard label="Overdue" value={formatCount(i.counts.overdue)} sub={formatMoney(i.amounts.overdue)} tone={i.counts.overdue ? "bad" : undefined} /></Linked>
              <StatCard label="Collection rate" value={formatPercent(i.rates.collection_rate_by_amount)} sub={`${formatPercent(i.rates.collection_rate_by_count)} by count`} />
              <Linked href="/business/invoices?deleted=true"><StatCard label="Deleted" value={formatCount(i.counts.deleted)} /></Linked>
            </div>
          )}
        </Panel>
      </div>
      <p className="text-[11px] text-outline">
        All time. Money paid through a link or invoice reaches the owner&apos;s account like any other transfer and isn&apos;t matched back yet, so &quot;paid&quot; counts only invoices marked paid.
      </p>
    </>
  );
}

function Linked({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="block h-full rounded-xl hover:ring-2 hover:ring-secondary-container transition-shadow [&>*]:h-full">{children}</Link>;
}
