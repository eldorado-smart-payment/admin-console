"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AreaSwitch, MetricsFilters, NoAccess, forbidden, monthLabel, periodText } from "@/components/business/parts";
import { BarChart } from "@/components/hubs/parts";
import { Alert, DataTable, Loading, PageHeader, Panel, StatCard, type Column } from "@/components/ui/kit";
import { formatCount, formatMoney, formatPercent } from "@/lib/format";
import { invoices, type InvoiceMetrics } from "@/lib/businessApi";
import { useApi, useFilters } from "@/lib/useApi";

export default function InvoiceMetricsPage() {
  return (
    <Suspense fallback={<Loading label="Loading invoice metrics..." />}>
      <Metrics />
    </Suspense>
  );
}

type TopPayer = InvoiceMetrics["top_payers"][number];
type TopCustomer = InvoiceMetrics["top_customers"][number];

function Metrics() {
  const params = useSearchParams();
  const router = useRouter();
  const { filters, set, reset } = useFilters({ start_date: "", end_date: "", user: params?.get("user") ?? "" });
  const m = useApi(() => invoices.metrics(filters), `biz-invoice-metrics:${JSON.stringify(filters)}`);
  const d = m.data;
  const dated = !!(filters.start_date || filters.end_date);

  const payerCols: Column<TopPayer>[] = [
    { key: "email", header: "Payer", render: (p) => <span className="font-bold break-all">{p.email}</span> },
    { key: "invoices", header: "Invoices", align: "right", render: (p) => formatCount(p.invoices) },
    { key: "invoiced", header: "Invoiced", align: "right", render: (p) => formatMoney(p.invoiced) },
    { key: "paid", header: "Paid", align: "right", render: (p) => formatMoney(p.paid) },
    { key: "outstanding", header: "Outstanding", align: "right", render: (p) => formatMoney(p.outstanding) },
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
    { key: "invoices", header: "Invoices", align: "right", render: (c) => formatCount(c.invoices) },
    { key: "amount", header: "Invoiced", align: "right", render: (c) => formatMoney(c.amount) },
  ];

  return (
    <>
      <PageHeader
        crumbs={["Payment links & invoices", "Invoices", "Metrics"]}
        title="Invoice metrics"
        description="How customers use invoices and how much gets collected."
        actions={<AreaSwitch base="/business/invoices" current="metrics" />}
      />
      <MetricsFilters filters={filters} set={set} reset={reset} />

      {forbidden(m.error) ? (
        <NoAccess what="Invoice metrics" permission="view invoice" />
      ) : m.error && !d ? (
        <Alert tone="error">{m.error}</Alert>
      ) : !d ? (
        <Loading label="Loading invoice metrics..." />
      ) : (
        <div className={`space-y-4 ${m.loading ? "opacity-60" : ""}`}>
          <p className="text-body-sm text-on-surface-variant">
            {periodText(d.period)}
            {filters.user && <> · customer <Link href={`/users/${filters.user}`} className="font-bold text-secondary hover:underline">#{filters.user}</Link></>}
            . Deleted invoices are left out except in &quot;Deleted&quot;.
          </p>
          <Alert tone="info">
            An invoice counts as paid only when it&apos;s marked paid. Payments into the owner&apos;s account aren&apos;t matched to invoices yet, so paid figures and collection rates can be lower than what customers actually received.
          </Alert>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label="Invoiced" value={formatMoney(d.amounts.invoiced)} sub={`${formatCount(d.counts.total)} invoices · average ${formatMoney(d.amounts.average)}`} />
            <StatCard label="Paid" value={formatMoney(d.amounts.paid)} sub={`${formatCount(d.counts.paid)} invoices`} tone="good" />
            <StatCard label="Outstanding" value={formatMoney(d.amounts.outstanding)} sub={`${formatCount(d.counts.unpaid)} unpaid`} />
            <StatCard label="Overdue" value={formatMoney(d.amounts.overdue)} sub={`${formatCount(d.counts.overdue)} invoices`} tone={d.counts.overdue ? "bad" : undefined} />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label="Collected (by amount)" value={formatPercent(d.rates.collection_rate_by_amount)} sub={`${formatPercent(d.rates.collection_rate_by_count)} by count, rejected left out`} />
            <StatCard label="Overdue rate" value={formatPercent(d.rates.overdue_rate)} sub="Overdue as a share of unpaid" tone={d.rates.overdue_rate > 25 ? "warn" : undefined} />
            <StatCard label="Opened by payer" value={formatPercent(d.rates.open_rate)} sub={`${formatCount(d.counts.opened_by_payer)} opened · ${formatCount(d.counts.not_opened)} not`} />
            <StatCard label="Due in 7 days" value={formatMoney(d.amounts.due_soon)} sub={`${formatCount(d.counts.due_soon)} invoices`} />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <StatCard label="Rejected" value={formatCount(d.counts.rejected)} />
            <StatCard label="Unpaid and switched off" value={formatCount(d.counts.inactive_unpaid)} tone={d.counts.inactive_unpaid ? "warn" : undefined} />
            <StatCard label="Highest invoice" value={formatMoney(d.amounts.highest)} />
            <StatCard label="Customers using invoices" value={formatCount(d.customers.using_feature)} />
            <StatCard
              label="New to invoices"
              value={d.customers.first_time_in_period === null ? "—" : formatCount(d.customers.first_time_in_period)}
              sub={dated ? "Sent their first invoice in this period" : "Pick dates to see this"}
            />
          </div>
          <StatCard label="Deleted" value={formatCount(d.counts.deleted)} />

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Invoiced, by month">
              <BarChart label="Invoiced" points={(d.monthly ?? []).map((x) => ({ label: monthLabel(x.month), value: x.invoiced }))} />
            </Panel>
            <Panel title="Paid, by month">
              <BarChart label="Paid" points={(d.monthly ?? []).map((x) => ({ label: monthLabel(x.month), value: x.paid }))} />
            </Panel>
          </div>
          <Panel title="By month">
            <table className="w-full text-body-sm">
              <thead>
                <tr className="text-left text-[10px] uppercase text-outline border-b border-outline-variant">
                  <th className="px-4 py-2">Month</th>
                  <th className="px-4 py-2 text-right">Created</th>
                  <th className="px-4 py-2 text-right">Invoiced</th>
                  <th className="px-4 py-2 text-right">Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {(d.monthly ?? []).map((x) => (
                  <tr key={x.month}>
                    <td className="px-4 py-2">{monthLabel(x.month)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatCount(x.created)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatMoney(x.invoiced)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatMoney(x.paid)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Top payers">
              <DataTable columns={payerCols} rows={d.top_payers ?? []} rowKey={(p) => p.email} empty="No payers yet." />
            </Panel>
            <Panel title="Top customers">
              <DataTable columns={customerCols} rows={d.top_customers ?? []} rowKey={(c) => c.user_id} empty="No customers yet." onRowClick={(c) => router.push(`/business/invoices?user=${c.user_id}`)} />
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
