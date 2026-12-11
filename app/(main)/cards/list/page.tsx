"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { LivemodeField, NoAccess, cardColumns, forbidden } from "@/components/cards/parts";
import { Chips } from "@/components/hubs/parts";
import { Alert, DataTable, FilterBar, Loading, PageHeader, Pager, Panel, SearchField, SelectField } from "@/components/ui/kit";
import { formatCount, labelize } from "@/lib/format";
import { CARD_CURRENCIES, CARD_STATES, listCards } from "@/lib/cardsApi";
import { useApi, useFilters } from "@/lib/useApi";

export default function CardsListPage() {
  return (
    <Suspense fallback={<Loading label="Loading cards..." />}>
      <Cards />
    </Suspense>
  );
}

function Cards() {
  const params = useSearchParams();
  const router = useRouter();
  const { filters, set, reset, page, setPage } = useFilters({
    search: "",
    currency: "",
    state: params?.get("state") ?? "",
    user: params?.get("user") ?? "",
    livemode: params?.get("livemode") ?? "",
  });
  const query = { ...filters, page };
  const list = useApi(() => listCards(query), `cards-list:${JSON.stringify(query)}`);

  return (
    <>
      <PageHeader crumbs={["Cards", "All cards"]} title="Cards" description="Every virtual card. Open one to see its balance and history, or to freeze or block it." />
      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Name, email, phone, last 4 digits, card id or alias" />
        <Chips
          label="State"
          value={filters.state}
          onChange={(v) => set("state", v)}
          options={[{ value: "", label: "All" }, ...CARD_STATES.map((s) => ({ value: s, label: labelize(s) }))]}
        />
        <SelectField label="Currency" value={filters.currency} onChange={(v) => set("currency", v)} options={CARD_CURRENCIES.map((c) => ({ value: c, label: c }))} className="w-32" />
        <LivemodeField value={filters.livemode} onChange={(v) => set("livemode", v)} />
      </FilterBar>
      {filters.user && (
        <Alert tone="info" onClose={() => set("user", "")}>
          Showing the cards of customer <b>#{filters.user}</b>.
        </Alert>
      )}

      {forbidden(list.error) ? (
        <NoAccess what="Cards" permission="view card" />
      ) : (
        <Panel title={list.data ? `${formatCount(list.data.count)} card${list.data.count === 1 ? "" : "s"}` : "Cards"}>
          <DataTable
            columns={cardColumns}
            rows={list.data?.data ?? []}
            rowKey={(c) => c.card_id}
            loading={list.loading}
            error={list.data ? null : list.error}
            empty="No cards match."
            onRowClick={(c) => router.push(`/cards/list/${encodeURIComponent(c.card_id)}`)}
          />
          <Pager meta={list.data} onPage={setPage} />
        </Panel>
      )}
    </>
  );
}
