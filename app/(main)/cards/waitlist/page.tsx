"use client";

import { Suspense } from "react";
import { CustomerCell, NoAccess, forbidden } from "@/components/cards/parts";
import { DateRangeFields } from "@/components/finance/Report";
import { useUrlFilters } from "@/components/growth/parts";
import { Chips } from "@/components/hubs/parts";
import { Alert, DataTable, ExportButtons, FilterBar, Loading, PageHeader, Pager, Panel, SearchField, StatCard, Tag, type Column } from "@/components/ui/kit";
import { formatCount, formatDateTime } from "@/lib/format";
import { WAITLIST_CURRENCIES, exportWaitlist, getWaitlistSummary, listWaitlist, type WaitlistEntry } from "@/lib/cardsApi";
import { useApi } from "@/lib/useApi";

const columns: Column<WaitlistEntry>[] = [
  { key: "customer", header: "Customer", render: (e) => <CustomerCell user={e.customer} /> },
  {
    key: "currencies",
    header: "Wants",
    render: (e) => (
      <span className="inline-flex gap-1">
        {e.wants_usd && <Tag tone="blue">USD</Tag>}
        {e.wants_ngn && <Tag tone="green">NGN</Tag>}
      </span>
    ),
  },
  {
    key: "comment",
    header: "What they'd like the card to offer",
    render: (e) => (e.comment ? <p className="whitespace-pre-wrap break-words max-w-[32rem] text-body-sm">{e.comment}</p> : <span className="text-outline">No comment</span>),
  },
  {
    key: "created_at",
    header: "Joined",
    className: "whitespace-nowrap",
    sortValue: (e) => e.created_at,
    render: (e) => (
      <div>
        <p>{formatDateTime(e.created_at)}</p>
        {e.updated_at && e.updated_at !== e.created_at && <p className="text-[11px] text-on-surface-variant">Edited {formatDateTime(e.updated_at)}</p>}
      </div>
    ),
  },
];

export default function CardWaitlistPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Waitlist />
    </Suspense>
  );
}

function Waitlist() {
  const { filters, set, reset, page, setPage } = useUrlFilters({ currency: "", has_comment: "", search: "", start_date: "", end_date: "" });
  const query = { ...filters, page };
  const list = useApi(() => listWaitlist(query), `card-waitlist:${JSON.stringify(query)}`);
  const summary = useApi(() => getWaitlistSummary(filters), `card-waitlist-summary:${JSON.stringify(filters)}`);
  const s = summary.data;
  const noAccess = forbidden(list) || forbidden(summary);
  // A tile sets the currency filter; clicking the one already chosen clears it.
  const pick = (currency: string) => set("currency", filters.currency === currency ? "" : currency);

  return (
    <>
      <PageHeader
        crumbs={["Cards", "Wait-list"]}
        title="Card wait-list"
        description="Customers who asked to be told when virtual cards are available, the currency they want, and what they'd like the card to offer."
        actions={!noAccess && <ExportButtons onExport={(format) => exportWaitlist(filters, format)} />}
      />
      {noAccess ? (
        <NoAccess what="The card wait-list" permission="cards.view_cardwaitlistentry" />
      ) : (
        <>
          {summary.error && !s && <Alert tone="error">{summary.error}</Alert>}
          <div className={`grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 ${summary.loading ? "opacity-60" : ""}`}>
            <Tile label="Waiting" value={s?.total} active={!filters.currency} onClick={() => set("currency", "")} />
            <Tile label="Want USD" value={s?.usd} sub={s ? `${formatCount(s.usd_only)} USD only` : undefined} active={filters.currency === "usd"} onClick={() => pick("usd")} />
            <Tile label="Want NGN" value={s?.ngn} sub={s ? `${formatCount(s.ngn_only)} NGN only` : undefined} active={filters.currency === "ngn"} onClick={() => pick("ngn")} />
            <Tile label="Want both" value={s?.both} active={filters.currency === "both"} onClick={() => pick("both")} />
            <Tile
              label="Left a comment"
              value={s?.with_comment}
              sub={s && s.total ? `${Math.round((s.with_comment / s.total) * 100)}% of those waiting` : undefined}
              active={filters.has_comment === "true"}
              onClick={() => set("has_comment", filters.has_comment === "true" ? "" : "true")}
            />
          </div>

          <FilterBar onReset={reset}>
            <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Comment, name, email or phone" />
            <div className="space-y-1">
              <p className="text-[10px] font-bold text-outline uppercase">Currency</p>
              <Chips label="Currency" value={filters.currency} onChange={(v) => set("currency", v)} options={[{ value: "", label: "Any" }, ...WAITLIST_CURRENCIES]} />
            </div>
            <label className="flex items-center gap-2 text-body-sm cursor-pointer self-end pb-2">
              <input type="checkbox" checked={filters.has_comment === "true"} onChange={(e) => set("has_comment", e.target.checked ? "true" : "")} />
              With comments only
            </label>
            <DateRangeFields from={filters.start_date} to={filters.end_date} onChange={(k, v) => set(k === "from" ? "start_date" : "end_date", v)} />
          </FilterBar>

          <Panel title={list.data ? `${formatCount(list.data.count)} ${list.data.count === 1 ? "entry" : "entries"}` : "Entries"}>
            <DataTable
              columns={columns}
              rows={list.data?.data ?? []}
              rowKey={(e) => String(e.id)}
              loading={list.loading}
              error={list.data ? null : list.error}
              empty={Object.values(filters).some(Boolean) ? "No one on the wait-list matches these filters." : "No one has joined the wait-list yet."}
            />
            <Pager meta={list.data} onPage={setPage} />
          </Panel>
        </>
      )}
    </>
  );
}

function Tile({ label, value, sub, active, onClick }: { label: string; value: number | undefined; sub?: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`text-left rounded-xl transition-shadow [&>*]:h-full ${active ? "ring-2 ring-secondary" : "hover:ring-2 hover:ring-secondary-container"}`}
    >
      <StatCard label={label} value={value === undefined ? "—" : formatCount(value)} sub={sub} />
    </button>
  );
}
