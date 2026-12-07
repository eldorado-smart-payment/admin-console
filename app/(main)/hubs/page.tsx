"use client";

import Link from "next/link";
import { DateRangeFields, PeriodNote } from "@/components/finance/Report";
import { HeadlineCards, PendingFailedNote, UnknownFeeNote, economicsColumns, getEconomicsOrNull } from "@/components/hubs/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, ExportButtons, FilterBar, Loading, PageHeader, Panel, monthToDate } from "@/components/ui/kit";
import { formatMoney } from "@/lib/format";
import { ECONOMICS_PATH, exportFile } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const HUBS = [
  { href: "/bill-payments", icon: "payments", title: "Bill Hub", text: "Bills by provider (9PSB, Flutterwave) and biller type.", product: "bills" },
  { href: "/hubs/cards", icon: "credit_card", title: "Card Top-up Hub", text: "Interswitch card top-ups by card type, with settlement.", product: "card_topups" },
  { href: "/hubs/transfers", icon: "swap_horiz", title: "Transfers Hub", text: "Interbank and P2P transfers through 9PSB.", product: "transfers" },
];

export default function HubsOverviewPage() {
  const { filters, set, reset } = useFilters({ ...monthToDate() });
  const { data, loading, error } = useApi(() => getEconomicsOrNull(filters), JSON.stringify(filters));

  return (
    <>
      <PageHeader
        crumbs={["Terminal", "Hubs"]}
        title="Business hubs"
        description="What customers paid, what providers charged and what Eldorado kept, for every product line."
        actions={<ExportButtons onExport={(fmt) => exportFile(ECONOMICS_PATH, filters, fmt, "finance-economics")} />}
      />
      <FilterBar onReset={reset}>
        <DateRangeFields from={filters.from} to={filters.to} onChange={(k, v) => set(k, v)} />
      </FilterBar>

      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : data === null ? (
        <Alert tone="info">
          The economics report needs the <b>view financial audit</b> permission. You can still open the Bill Hub if you have the bill audit permission.
        </Alert>
      ) : !data ? (
        <Loading label="Loading economics..." />
      ) : (
        <div className={`space-y-4 sm:space-y-6 ${loading ? "opacity-60" : ""}`}>
          <PeriodNote period={data.period} />
          <HeadlineCards row={data.totals} />
          <UnknownFeeNote row={data.totals} />
          <PendingFailedNote row={data.totals} />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            {HUBS.map((h) => {
              const row = data.by_product.find((p) => p.product === h.product);
              return (
                <Link key={h.href} href={h.href} className="group bg-white rounded-xl border border-outline-variant p-4 hover:border-secondary transition-colors">
                  <div className="flex items-center gap-2 mb-1">
                    <Icon name={h.icon} className="text-secondary" />
                    <h3 className="font-bold text-primary group-hover:underline">{h.title}</h3>
                    <Icon name="arrow_forward" className="ml-auto text-outline text-[18px]" />
                  </div>
                  <p className="text-[12px] text-on-surface-variant mb-3">{h.text}</p>
                  {row ? (
                    <dl className="grid grid-cols-2 gap-2 text-[12px]">
                      <div><dt className="text-outline">Customer paid</dt><dd className="font-bold tabular-nums">{formatMoney(row.customer_paid)}</dd></div>
                      <div><dt className="text-outline">Net profit</dt><dd className={`font-bold tabular-nums ${Number(row.net_profit) < 0 ? "text-error" : "text-green-700"}`}>{formatMoney(row.net_profit)}</dd></div>
                    </dl>
                  ) : (
                    <p className="text-[12px] text-outline">No activity in this period.</p>
                  )}
                </Link>
              );
            })}
          </div>

          <Panel title="By product">
            <DataTable
              columns={economicsColumns("product", "Product", { stampDuty: true, cashback: true, agent: true })}
              rows={data.by_product}
              rowKey={(r) => r.product}
              empty="No activity in this period."
            />
          </Panel>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-6">
            <Panel title="Wallet funding by channel">
              <DataTable columns={economicsColumns("channel", "Channel")} rows={data.wallet_funding.by_channel} rowKey={(r) => r.channel} empty="No wallet funding in this period." />
            </Panel>
            <Panel title="Other by channel">
              <DataTable columns={economicsColumns("channel", "Channel")} rows={data.other.by_channel} rowKey={(r) => r.channel} empty="Nothing else in this period." />
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
