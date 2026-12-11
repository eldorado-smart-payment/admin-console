"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { KIND_LABEL, LivemodeField, NoAccess, forbidden, paymentColumns } from "@/components/cards/parts";
import { Chips } from "@/components/hubs/parts";
import { Alert, DataTable, FilterBar, Loading, PageHeader, Pager, Panel, SearchField } from "@/components/ui/kit";
import { formatCount, labelize } from "@/lib/format";
import { PAYMENT_KINDS, PAYMENT_STATUSES, listCardPayments } from "@/lib/cardsApi";
import { useApi, useFilters } from "@/lib/useApi";

export default function CardPaymentsPage() {
  return (
    <Suspense fallback={<Loading label="Loading card payments..." />}>
      <Payments />
    </Suspense>
  );
}

function Payments() {
  const params = useSearchParams();
  const router = useRouter();
  const p = (k: string) => params?.get(k) ?? "";
  const { filters, set, reset, page, setPage } = useFilters({
    kind: p("kind"),
    status: p("status"),
    search: "",
    older_than: p("older_than"),
    user: p("user"),
    card: p("card"),
    livemode: p("livemode"),
  });
  const query = { ...filters, page };
  const list = useApi(() => listCardPayments(query), `card-payments:${JSON.stringify(query)}`);
  const stuck = filters.status === "processing" && filters.older_than === "30";

  return (
    <>
      <PageHeader
        crumbs={["Cards", "Payments"]}
        title="Card payments"
        description="Every card creation, funding and withdrawal. A payment stays processing until the issuer's answer is clear; open it to re-check with the issuer or settle it."
      />
      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Reference, customer email or phone" />
        <Chips label="Kind" value={filters.kind} onChange={(v) => set("kind", v)} options={[{ value: "", label: "All" }, ...PAYMENT_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))]} />
        <Chips
          label="Status"
          value={filters.status}
          onChange={(v) => {
            set("status", v);
            if (v !== "processing") set("older_than", "");
          }}
          options={[{ value: "", label: "All" }, ...PAYMENT_STATUSES.map((s) => ({ value: s, label: labelize(s) }))]}
        />
        <label className="flex items-center gap-2 text-body-sm pb-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={stuck}
            onChange={(e) => {
              set("status", e.target.checked ? "processing" : "");
              set("older_than", e.target.checked ? "30" : "");
            }}
          />
          Stuck (processing over 30 min)
        </label>
        <LivemodeField value={filters.livemode} onChange={(v) => set("livemode", v)} />
      </FilterBar>
      {(filters.card || filters.user) && (
        <Alert
          tone="info"
          onClose={() => {
            set("card", "");
            set("user", "");
          }}
        >
          Showing payments {filters.card ? <>for card <b className="font-mono">{filters.card}</b></> : <>of customer <b>#{filters.user}</b></>}.
        </Alert>
      )}
      {filters.older_than && !stuck && <Alert tone="info" onClose={() => set("older_than", "")}>Only payments older than {filters.older_than} minutes.</Alert>}

      {forbidden(list.error) ? (
        <NoAccess what="Card payments" permission="view card payment" />
      ) : (
        <Panel title={list.data ? `${formatCount(list.data.count)} payment${list.data.count === 1 ? "" : "s"}` : "Payments"}>
          <DataTable
            columns={paymentColumns}
            rows={list.data?.data ?? []}
            rowKey={(r) => r.reference}
            loading={list.loading}
            error={list.data ? null : list.error}
            empty={stuck ? "No stuck payments. Everything has settled." : "No payments match."}
            onRowClick={(r) => router.push(`/cards/payments/${encodeURIComponent(r.reference)}`)}
          />
          <Pager meta={list.data} onPage={setPage} />
        </Panel>
      )}
    </>
  );
}
