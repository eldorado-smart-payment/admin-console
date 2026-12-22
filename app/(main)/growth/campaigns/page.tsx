"use client";

import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { DateRangeFields } from "@/components/finance/Report";
import { BudgetBar, CampaignTag, KIND_LABEL, LinkButton, optionsOf, useUrlFilters } from "@/components/growth/parts";
import { DataTable, FilterBar, Loading, PageHeader, Pager, Panel, SearchField, SelectField, type Column } from "@/components/ui/kit";
import { formatDateTime, labelize } from "@/lib/format";
import { CAMPAIGN_CATEGORIES, CAMPAIGN_KINDS, CAMPAIGN_STATUSES, listCampaigns, type Campaign, type CampaignKind } from "@/lib/growthApi";
import { useApi } from "@/lib/useApi";

export default function CampaignsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Campaigns />
    </Suspense>
  );
}

function Campaigns() {
  const router = useRouter();
  const [now] = useState(() => Date.now());
  const { filters, set, reset, page, setPage } = useUrlFilters({ search: "", kind: "", status: "", category: "", start_date: "", end_date: "" });
  // "Live" isn't a status on the server: it's an approved campaign inside its dates.
  const { status, ...rest } = filters;
  const query = { ...rest, ...(status === "live" ? { live: "true" } : { status }), page, page_size: 25 };
  const list = useApi(() => listCampaigns(query), `growth-campaigns:${JSON.stringify(query)}`);

  const columns: Column<Campaign>[] = [
    {
      key: "name",
      header: "Campaign",
      render: (c) => (
        <div className="max-w-80">
          <p className="font-bold text-primary truncate">{c.name}</p>
          <p className="text-[11px] text-outline truncate">{KIND_LABEL[c.kind] ?? c.kind} · {labelize(c.category)}{c.owner_department ? ` · ${c.owner_department}` : ""}</p>
        </div>
      ),
    },
    { key: "status", header: "Status", render: (c) => <CampaignTag campaign={c} now={now} /> },
    { key: "dates", header: "Runs", className: "whitespace-nowrap", render: (c) => <><p>{formatDateTime(c.starts_at)}</p><p className="text-[11px] text-outline">to {formatDateTime(c.ends_at)}</p></> },
    { key: "budget", header: "Budget committed", render: (c) => <BudgetBar budget={c.budget} committed={c.committed} /> },
    { key: "created_by", header: "Created by", render: (c) => c.created_by?.name || <span className="text-outline">—</span> },
  ];

  return (
    <>
      <PageHeader
        crumbs={["Growth Hub", "Campaigns"]}
        title="Campaigns"
        description="A campaign starts as a draft, is submitted, and pays nothing until someone approves it."
        actions={<LinkButton href="/growth/campaigns/new" icon="add">New campaign</LinkButton>}
      />
      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Name or description" />
        <SelectField label="Type" value={filters.kind} onChange={(v) => set("kind", v)} options={optionsOf(CAMPAIGN_KINDS, (k) => KIND_LABEL[k as CampaignKind])} />
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={["live", ...CAMPAIGN_STATUSES].map((value) => ({ value, label: value === "live" ? "Live now" : value === "pending_approval" ? "Awaiting approval" : labelize(value) }))} />
        <SelectField label="Category" value={filters.category} onChange={(v) => set("category", v)} options={CAMPAIGN_CATEGORIES} />
        <DateRangeFields from={filters.start_date} to={filters.end_date} onChange={(k, v) => set(k === "from" ? "start_date" : "end_date", v)} />
      </FilterBar>
      <Panel>
        <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(c) => c.id} loading={list.loading} error={list.error} empty="No campaigns match these filters." onRowClick={(c) => router.push(`/growth/campaigns/${c.id}`)} />
        <Pager meta={list.data} onPage={setPage} />
      </Panel>
    </>
  );
}
