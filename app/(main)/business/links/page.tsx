"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import {
  ACTION_TEXT, ActionButtons, AreaSwitch, LinkStateTag, NoAccess, OwnerCell, ReasonModal, SelectionBar, actionEffect, bulkSummary, forbidden,
  selectColumn, useSelection,
} from "@/components/business/parts";
import { Chips } from "@/components/hubs/parts";
import {
  Alert, DataTable, FilterBar, Loading, NoticeBar, PageHeader, Pager, Panel, SearchField, SelectField, TextField, type Column, type Notice,
} from "@/components/ui/kit";
import { formatCount, formatCurrency, formatDateTime } from "@/lib/format";
import { DELETED_OPTIONS, linkBlock, linkStateQuery, paymentLinks, recordActions, type PaymentLink, type RecordAction } from "@/lib/businessApi";
import { useApi, useFilters } from "@/lib/useApi";

const STATES = [
  { value: "", label: "All" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Switched off" },
  { value: "completed", label: "Completed" },
];

export default function PaymentLinksPage() {
  return (
    <Suspense fallback={<Loading label="Loading payment links..." />}>
      <Links />
    </Suspense>
  );
}

function Links() {
  const params = useSearchParams();
  const router = useRouter();
  const p = (k: string) => params?.get(k) ?? "";
  const { filters, set, reset, page, setPage } = useFilters({
    search: "", state: p("state"), deleted: p("deleted"), user: p("user"), start_date: "", end_date: "",
  });
  const { state, ...rest } = filters;
  const query = { ...rest, ...linkStateQuery(state), page };
  const list = useApi(() => paymentLinks.list(query), `biz-links:${JSON.stringify(query)}`);
  const sel = useSelection();
  const [acting, setActing] = useState<{ link: PaymentLink; action: RecordAction } | null>(null);
  const [bulk, setBulk] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const rows = list.data?.data ?? [];

  const columns: Column<PaymentLink>[] = [
    selectColumn(sel, rows),
    {
      key: "link",
      header: "Link",
      render: (l) => (
        <div className="min-w-0 max-w-[18rem]">
          <p className="font-bold truncate" title={l.description ?? ""}>{l.description || "No description"}</p>
          <p className="font-mono text-[11px] text-on-surface-variant truncate" title={l.payment_link_id}>{l.reference_id ?? l.payment_link_id}</p>
        </div>
      ),
    },
    { key: "owner", header: "Owner", render: (l) => <OwnerCell owner={l.owner} /> },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      sortValue: (l) => (l.amount === null ? null : Number(l.amount)),
      render: (l) => (l.amount === null ? <span className="text-on-surface-variant">Open amount</span> : formatCurrency(l.amount, l.currency)),
    },
    {
      key: "views",
      header: "Views",
      align: "right",
      sortValue: (l) => l.view_count,
      render: (l) => (
        <div>
          <p className="tabular-nums">{formatCount(l.view_count)}</p>
          {l.last_viewed_at && <p className="text-[11px] text-on-surface-variant whitespace-nowrap">last {formatDateTime(l.last_viewed_at)}</p>}
        </div>
      ),
    },
    { key: "state", header: "State", render: (l) => <LinkStateTag link={l} /> },
    { key: "created_at", header: "Created", sortValue: (l) => l.created_at, render: (l) => <span className="whitespace-nowrap">{formatDateTime(l.created_at)}</span> },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (l) => <ActionButtons compact actions={recordActions(l, linkBlock(l))} onPick={(action) => setActing({ link: l, action })} />,
    },
  ];

  return (
    <>
      <PageHeader
        crumbs={["Payment links & invoices", "Payment links"]}
        title="Payment links"
        description="Every customer's payment links. Switching one off or deleting it stops its pay page; a deleted link can be restored."
        actions={<AreaSwitch base="/business/links" current="list" />}
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Owner, description, reference or link id" />
        <Chips label="State" value={filters.state} onChange={(v) => set("state", v)} options={STATES} />
        <SelectField label="Deleted" value={filters.deleted} onChange={(v) => set("deleted", v)} options={DELETED_OPTIONS} placeholder="Hide deleted" className="w-40" />
        <TextField label="Created from" type="date" value={filters.start_date} onChange={(v) => set("start_date", v)} className="w-40" />
        <TextField label="To" type="date" value={filters.end_date} onChange={(v) => set("end_date", v)} className="w-40" />
      </FilterBar>
      {filters.user && <Alert tone="info" onClose={() => set("user", "")}>Showing the links of customer <b>#{filters.user}</b>.</Alert>}
      <SelectionBar count={sel.ids.length} noun="link" onClear={sel.clear} onDelete={() => setBulk(true)} />

      {forbidden(list.error) ? (
        <NoAccess what="Payment links" permission="view payment link" />
      ) : (
        <Panel title={list.data ? `${formatCount(list.data.count)} payment link${list.data.count === 1 ? "" : "s"}` : "Payment links"}>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(l) => l.id}
            loading={list.loading}
            error={list.data ? null : list.error}
            empty="No payment links match."
            onRowClick={(l) => router.push(`/business/links/${l.id}`)}
          />
          <Pager meta={list.data} onPage={setPage} />
        </Panel>
      )}

      {acting && (
        <ReasonModal
          title={`${ACTION_TEXT[acting.action].label} “${acting.link.description || acting.link.reference_id || `#${acting.link.id}`}”`}
          effect={actionEffect(acting.action, "payment link")}
          button={ACTION_TEXT[acting.action].label}
          danger={ACTION_TEXT[acting.action].danger}
          onClose={() => setActing(null)}
          run={async (reason) => {
            const res = await paymentLinks.act(acting.link.id, acting.action, reason);
            setActing(null);
            setNotice({ tone: "success", text: res.message || "Payment link updated." });
            if (acting.action === "delete") sel.setMany([acting.link.id], false);
            list.reload();
          }}
        />
      )}
      {bulk && (
        <ReasonModal
          title={`Delete ${formatCount(sel.ids.length)} payment link${sel.ids.length === 1 ? "" : "s"}?`}
          effect={actionEffect("delete", "payment link")}
          button={`Delete ${formatCount(sel.ids.length)}`}
          danger
          onClose={() => setBulk(false)}
          run={async (reason) => {
            const res = await paymentLinks.bulkDelete(sel.ids, reason);
            setBulk(false);
            sel.clear();
            setNotice({ tone: res.data.skipped_ids?.length ? "warning" : "success", text: bulkSummary(res.data, "payment link") });
            list.reload();
          }}
        />
      )}
    </>
  );
}
