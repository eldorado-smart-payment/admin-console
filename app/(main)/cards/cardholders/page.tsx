"use client";

import { useRouter } from "next/navigation";
import { CustomerCell, LivemodeField, NoAccess, TestTag, forbidden } from "@/components/cards/parts";
import { DataTable, FilterBar, PageHeader, Pager, Panel, SearchField, Tag, type Column } from "@/components/ui/kit";
import { formatCount, formatDateTime } from "@/lib/format";
import { listCardholders, type Cardholder } from "@/lib/cardsApi";
import { useApi, useFilters } from "@/lib/useApi";

const columns: Column<Cardholder>[] = [
  { key: "user", header: "Customer", render: (h) => <CustomerCell user={h.user} /> },
  { key: "cardholder_id", header: "Cardholder id", render: (h) => <span className="font-mono text-[12px]">{h.cardholder_id}</span> },
  {
    key: "kyc",
    header: "KYC",
    render: (h) => (
      <div>
        <Tag value={h.kyc_status} />
        {h.verification_error && <p className="text-[11px] text-error mt-0.5 max-w-[16rem] truncate" title={h.verification_error}>{h.verification_error}</p>}
      </div>
    ),
  },
  { key: "active", header: "Active", render: (h) => <span className="inline-flex gap-1"><Tag value={h.is_active} /><TestTag livemode={h.livemode} /></span> },
  { key: "cards", header: "Cards", align: "right", render: (h) => formatCount(h.card_count), sortValue: (h) => h.card_count },
  { key: "created_at", header: "Created", render: (h) => formatDateTime(h.created_at), sortValue: (h) => h.created_at },
];

export default function CardholdersPage() {
  const router = useRouter();
  const { filters, set, reset, page, setPage } = useFilters({ search: "", kyc_status: "", livemode: "" });
  const query = { ...filters, page };
  const list = useApi(() => listCardholders(query), `cardholders:${JSON.stringify(query)}`);

  return (
    <>
      <PageHeader crumbs={["Cards", "Cardholders"]} title="Cardholders" description="Customers registered with the card issuer, with their KYC status at the issuer." />
      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Name, email or phone" />
        <SearchField label="KYC status" value={filters.kyc_status} onChange={(v) => set("kyc_status", v)} placeholder="e.g. verified" className="w-44" />
        <LivemodeField value={filters.livemode} onChange={(v) => set("livemode", v)} />
      </FilterBar>
      {forbidden(list.error) ? (
        <NoAccess what="Cardholders" permission="view cardholder" />
      ) : (
        <Panel title={list.data ? `${formatCount(list.data.count)} cardholder${list.data.count === 1 ? "" : "s"}` : "Cardholders"}>
          <DataTable
            columns={columns}
            rows={list.data?.data ?? []}
            rowKey={(h) => h.cardholder_id}
            loading={list.loading}
            error={list.data ? null : list.error}
            empty="No cardholders match."
            onRowClick={(h) => router.push(`/cards/cardholders/${encodeURIComponent(h.cardholder_id)}`)}
          />
          <Pager meta={list.data} onPage={setPage} />
        </Panel>
      )}
    </>
  );
}
