"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AreaSwitch, MetricsFilters, NoAccess, forbidden, monthLabel, periodText } from "@/components/business/parts";
import { BarChart } from "@/components/hubs/parts";
import { Alert, DataTable, Loading, PageHeader, Panel, StatCard, Tag, type Column } from "@/components/ui/kit";
import { formatCount, formatCurrency, formatDateTime, formatMoney } from "@/lib/format";
import { paymentLinks, type LinkMetrics } from "@/lib/businessApi";
import { useApi, useFilters } from "@/lib/useApi";

export default function LinkMetricsPage() {
  return (
    <Suspense fallback={<Loading label="Loading link metrics..." />}>
      <Metrics />
    </Suspense>
  );
}

type TopViewed = LinkMetrics["top_viewed"][number];
type TopCustomer = LinkMetrics["top_customers"][number];

function Metrics() {
  const params = useSearchParams();
  const router = useRouter();
  const { filters, set, reset } = useFilters({ start_date: "", end_date: "", user: params?.get("user") ?? "" });
  const m = useApi(() => paymentLinks.metrics(filters), `biz-link-metrics:${JSON.stringify(filters)}`);
  const d = m.data;
  const dated = !!(filters.start_date || filters.end_date);

  const viewedCols: Column<TopViewed>[] = [
    { key: "description", header: "Link", render: (l) => <span className="font-bold">{l.description || "No description"}</span> },
    { key: "amount", header: "Amount", align: "right", render: (l) => (l.amount === null ? "Open amount" : formatCurrency(l.amount)) },
    { key: "views", header: "Views", align: "right", render: (l) => formatCount(l.view_count) },
    { key: "last", header: "Last viewed", render: (l) => formatDateTime(l.last_viewed_at) },
    { key: "active", header: "", render: (l) => (l.is_active ? <Tag tone="green">Active</Tag> : <Tag tone="amber">Switched off</Tag>) },
  ];
  const customerCols: Column<TopCustomer>[] = [
    {
      key: "name",
      header: "Customer",
      render: (c) => (
        <div>
          <Link href={`/users/${c.user_id}`} onClick={(e) => e.stopPropagation()} className="font-bold text-secondary hover:underline">{c.name || c.email || `#${c.user_id}`}</Link>
          <p className="text-[11px] text-on-surface-variant">{c.email}</p>
        </div>
      ),
    },
    { key: "links", header: "Links", align: "right", render: (c) => formatCount(c.links) },
  ];

  return (
    <>
      <PageHeader
        crumbs={["Payment links & invoices", "Payment links", "Metrics"]}
        title="Payment link metrics"
        description="How customers use payment links. Views are pay-page opens, not payments: money paid through a link isn't matched back to it."
        actions={<AreaSwitch base="/business/links" current="metrics" />}
      />
      <MetricsFilters filters={filters} set={set} reset={reset} />

      {forbidden(m.error) ? (
        <NoAccess what="Payment link metrics" permission="view payment link" />
      ) : m.error && !d ? (
        <Alert tone="error">{m.error}</Alert>
      ) : !d ? (
        <Loading label="Loading link metrics..." />
      ) : (
        <div className={`space-y-4 ${m.loading ? "opacity-60" : ""}`}>
          <p className="text-body-sm text-on-surface-variant">
            {periodText(d.period)}
            {filters.user && <> · customer <Link href={`/users/${filters.user}`} className="font-bold text-secondary hover:underline">#{filters.user}</Link></>}
            . Deleted links are left out except in &quot;Deleted&quot;.
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
            <StatCard label="Links" value={formatCount(d.counts.total)} />
            <StatCard label="Active" value={formatCount(d.counts.active)} tone="good" />
            <StatCard label="Switched off" value={formatCount(d.counts.inactive)} />
            <StatCard label="Completed" value={formatCount(d.counts.completed)} />
            <StatCard label="Fixed amount" value={formatCount(d.counts.fixed_amount)} />
            <StatCard label="Open amount" value={formatCount(d.counts.open_amount)} />
            <StatCard label="Deleted" value={formatCount(d.counts.deleted)} />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label="Fixed amounts, total" value={formatMoney(d.fixed_amounts.total)} sub={`${formatMoney(d.fixed_amounts.active_total)} on active links`} />
            <StatCard label="Average fixed amount" value={formatMoney(d.fixed_amounts.average)} sub={`Highest ${formatMoney(d.fixed_amounts.highest)}`} />
            <StatCard label="Pay page views" value={formatCount(d.views.total)} sub={`${d.views.average_per_link} per link · last ${formatDateTime(d.views.last_viewed_at)}`} />
            <StatCard
              label="Links never opened"
              value={formatCount(d.views.links_never_viewed)}
              sub={`${formatCount(d.views.links_viewed)} opened at least once`}
              tone={d.views.links_never_viewed > d.views.links_viewed ? "warn" : undefined}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <StatCard label="Customers using links" value={formatCount(d.customers.using_feature)} />
            <StatCard
              label="New to links"
              value={d.customers.first_time_in_period === null ? "—" : formatCount(d.customers.first_time_in_period)}
              sub={dated ? "Made their first link in this period" : "Pick dates to see this"}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Links created, by month">
              <BarChart label="Created" format={(v) => formatCount(v)} points={(d.monthly ?? []).map((x) => ({ label: monthLabel(x.month), value: x.created }))} />
            </Panel>
            <Panel title="Pay page views, by month">
              <BarChart label="Views" format={(v) => formatCount(v)} points={(d.monthly ?? []).map((x) => ({ label: monthLabel(x.month), value: x.views }))} />
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
            <Panel title="Most viewed links">
              <DataTable columns={viewedCols} rows={d.top_viewed ?? []} rowKey={(l) => l.id} empty="No views yet." onRowClick={(l) => router.push(`/business/links/${l.id}`)} />
            </Panel>
            <Panel title="Top customers">
              <DataTable columns={customerCols} rows={d.top_customers ?? []} rowKey={(c) => c.user_id} empty="No customers yet." onRowClick={(c) => router.push(`/business/links?user=${c.user_id}`)} />
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
