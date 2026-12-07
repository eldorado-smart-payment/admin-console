"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DateRangeFields, PeriodNote } from "@/components/finance/Report";
import { interswitchColumns, journalColumns } from "@/components/finance/journal";
import { ProviderExceptions } from "@/components/hubs/ProviderExceptions";
import {
  BarChart, HeadlineCards, PendingFailedNote, Segments, UnknownFeeNote, economicsColumns, getEconomicsOrNull,
} from "@/components/hubs/parts";
import {
  Alert, DataTable, DetailGrid, ExportButtons, FilterBar, Loading, PageHeader, Pager, Panel, SelectField,
  monthToDate, type Column,
} from "@/components/ui/kit";
import { formatCount, formatMoney, labelize, toNumber } from "@/lib/format";
import {
  CARD_TYPES, INTERSWITCH_TXN_PATH, exportFile, getInterswitchSummary, listInterswitchTransactions, listJournal,
  type Report,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

type View = "card_types" | "settlement" | "transactions" | "exceptions";

export default function CardTopupHubPage() {
  const { filters, set, reset } = useFilters({ ...monthToDate() });
  const [view, setView] = useState<View>("card_types");
  const [cardType, setCardType] = useState("");
  const econ = useApi(() => getEconomicsOrNull({ ...filters, provider: "interswitch" }), `econ-isw:${JSON.stringify(filters)}`);
  const isw = useApi(() => getInterswitchSummary(filters), `isw-summary:${JSON.stringify(filters)}`);

  const cards = econ.data?.card_topups;
  const cardTypes = cards?.by_provider.find((p) => p.provider === "interswitch")?.card_types ?? cards?.by_provider[0]?.card_types ?? [];

  return (
    <>
      <PageHeader
        crumbs={["Hubs", "Card Top-up Hub"]}
        title="Card Top-up Hub"
        description="Wallet top-ups paid by card through Interswitch. Customer paid is the card charge; our fee comes out of it and the rest is credited to the wallet."
      />
      <FilterBar onReset={reset}>
        <DateRangeFields from={filters.from} to={filters.to} onChange={(k, v) => set(k, v)} />
      </FilterBar>

      {econ.error ? (
        <Alert tone="error">{econ.error}</Alert>
      ) : econ.data === null ? (
        <Alert tone="info">The headline figures need the <b>view financial audit</b> permission.</Alert>
      ) : !cards ? (
        <Loading label="Loading figures..." />
      ) : (
        <>
          <HeadlineCards row={cards.totals} providerLabel="Interswitch fee" />
          <UnknownFeeNote row={cards.totals} />
          <PendingFailedNote row={cards.totals} />
        </>
      )}
      <PeriodNote period={econ.data?.period ?? isw.data?.period} />

      <Segments<View>
        value={view}
        onChange={setView}
        options={[
          { value: "card_types", label: "By card type" },
          { value: "settlement", label: "Settlement" },
          { value: "transactions", label: "Transactions" },
          { value: "exceptions", label: "Exceptions" },
        ]}
      />

      {view === "card_types" &&
        (cards ? (
          <Panel title="By card type">
            <p className="px-4 pt-3 text-[12px] text-on-surface-variant">Interswitch&apos;s fee differs by scheme. Click a card type to see its top-ups.</p>
            <DataTable
              columns={economicsColumns("card_type", "Card type") as Column<Record<string, unknown>>[]}
              rows={cardTypes}
              rowKey={(r) => String(r.card_type)}
              empty="No card top-ups in this period."
              onRowClick={(r) => {
                setCardType(String(r.card_type));
                setView("transactions");
              }}
            />
          </Panel>
        ) : (
          <Alert tone="info">Card type figures come from the economics report.</Alert>
        ))}

      {view === "settlement" && <Settlement summary={isw} dates={filters} />}
      {view === "transactions" && <Transactions dates={filters} cardType={cardType} onCardType={setCardType} />}
      {view === "exceptions" && <Exceptions />}
    </>
  );
}

function Settlement({ summary, dates }: { summary: { data: Report | null; error: string | null }; dates: { from: string; to: string } }) {
  const daily = useApi(() => getInterswitchSummary({ ...dates, group_by: "day" }), `isw-daily:${JSON.stringify(dates)}`);
  if (summary.error) return <Alert tone="error">{summary.error}</Alert>;
  if (!summary.data) return <Loading />;
  const t = summary.data.totals as Record<string, unknown>;
  const n = (k: string) => toNumber(t[k]) ?? 0;
  const exceptions = Object.entries((t.open_exceptions as Record<string, number>) ?? {});
  return (
    <>
      {n("retained_after_remittance") < 0 && (
        <Alert tone="warning">
          We have credited customers {formatMoney(-n("retained_after_remittance"))} more than Interswitch has settled so far.
        </Alert>
      )}
      {n("settlement_variance") !== 0 && (
        <Alert tone="error">
          Settlement variance {formatMoney(t.settlement_variance)}: Interswitch paid a different amount than its fees imply.
        </Alert>
      )}
      <Panel title="Settlement position">
        <DetailGrid
          items={[
            { label: "Charged to cards", value: formatMoney(t.gross_collected) },
            { label: "Credited to wallets", value: formatMoney(t.remitted_to_customers) },
            { label: "Interswitch fees", value: formatMoney(t.provider_fees) },
            { label: "Expected settlement", value: formatMoney(t.expected_settlement) },
            { label: "Settled", value: `${formatMoney(t.settled_amount)} (${formatCount(t.settled_count)})` },
            { label: "Settlement variance", value: <b className={n("settlement_variance") !== 0 ? "text-error" : ""}>{formatMoney(t.settlement_variance)}</b> },
            { label: "Retained after remittance", value: <b className={n("retained_after_remittance") < 0 ? "text-error" : ""}>{formatMoney(t.retained_after_remittance)}</b> },
            { label: "Unsettled", value: `${formatMoney(t.unsettled_amount)} (${formatCount(t.unsettled_count)})` },
            {
              label: "Open exceptions",
              value: exceptions.length ? exceptions.map(([k, c]) => `${labelize(k)}: ${c}`).join(" · ") : "None",
            },
          ]}
        />
      </Panel>
      <Panel title="Charged to cards per day">
        {daily.data ? (
          <BarChart
            label="Charged to cards"
            points={(daily.data.breakdown ?? []).map((r) => ({ label: String(r.period ?? ""), value: toNumber(r.gross_collected) ?? 0 }))}
          />
        ) : daily.error ? (
          <div className="p-4"><Alert tone="error">{daily.error}</Alert></div>
        ) : (
          <Loading />
        )}
      </Panel>
    </>
  );
}

function Transactions({ dates, cardType, onCardType }: { dates: { from: string; to: string }; cardType: string; onCardType: (v: string) => void }) {
  const router = useRouter();
  const { page, setPage } = useFilters({});
  // One card type: the journal filtered by category; all types: the Interswitch list with settlement columns.
  const query = cardType
    ? { provider: "interswitch", category: cardType, date_from: dates.from, date_to: dates.to, page, page_size: 25 }
    : { ...dates, page, page_size: 25 };
  const { data, loading, error } = useApi(
    () => (cardType ? listJournal(query) : listInterswitchTransactions(query)),
    `hub-isw-txn:${JSON.stringify(query)}`,
  );
  return (
    <>
      <FilterBar>
        <SelectField
          label="Card type"
          value={cardType}
          onChange={(v) => {
            onCardType(v);
            setPage(1);
          }}
          options={CARD_TYPES.map((c) => ({ value: c, label: c === "CARD" ? "Other card" : c === "UNKNOWN" ? "Unknown" : c }))}
          placeholder="All card types"
        />
        {!cardType && (
          <div className="ml-auto">
            <ExportButtons onExport={(fmt) => exportFile(INTERSWITCH_TXN_PATH, dates, fmt, "interswitch-transactions")} />
          </div>
        )}
      </FilterBar>
      <Panel>
        <DataTable
          columns={cardType ? journalColumns : interswitchColumns}
          rows={data?.data ?? []}
          rowKey={(e) => e.id}
          loading={loading}
          error={error}
          empty="No card top-ups match."
          onRowClick={(e) => router.push(`/finance/journal/${e.id}`)}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}

function Exceptions() {
  return <ProviderExceptions provider="interswitch" />;
}
