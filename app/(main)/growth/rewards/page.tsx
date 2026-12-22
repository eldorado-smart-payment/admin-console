"use client";

import { Suspense, useState } from "react";
import { DateRangeFields } from "@/components/finance/Report";
import { REWARD_KIND_LABEL, RewardModal, optionsOf, rewardColumns, useUrlFilters } from "@/components/growth/parts";
import { Chips } from "@/components/hubs/parts";
import { DataTable, FilterBar, Loading, NoticeBar, PageHeader, Pager, Panel, SearchField, SelectField, TextField, type Notice } from "@/components/ui/kit";
import { REWARD_KINDS, REWARD_STATUSES, listRewards, type Reward } from "@/lib/growthApi";
import { labelize } from "@/lib/format";
import { useApi } from "@/lib/useApi";

const VIEWS = [
  { value: "", label: "All" },
  { value: "review", label: "Needs review" },
  { value: "failed", label: "Crediting failed" },
  { value: "flagged", label: "Flagged" },
];
const VIEW_QUERY: Record<string, Record<string, string>> = { review: { review_required: "true" }, failed: { failed: "true" }, flagged: { flagged: "true" } };

export default function RewardsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Rewards />
    </Suspense>
  );
}

function Rewards() {
  const { filters, set, reset, page, setPage } = useUrlFilters({ view: "", search: "", status: "", kind: "", campaign_id: "", user_id: "", start_date: "", end_date: "" });
  const { view, ...rest } = filters;
  const query = { ...rest, ...VIEW_QUERY[view], page, page_size: 25 };
  const list = useApi(() => listRewards(query), `growth-rewards:${JSON.stringify(query)}`);
  const [open, setOpen] = useState<Reward | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  // These two views each fix the status, so a status filter could only empty them.
  const pickView = (v: string) => {
    set("view", v);
    if (v === "review" || v === "failed") set("status", "");
  };

  return (
    <>
      <PageHeader crumbs={["Growth Hub", "Rewards"]} title="Rewards" description="Money earned in the Growth Hub. Approved rewards go to the customer's reward balance, never the main wallet." />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <Chips label="View" value={view} onChange={pickView} options={VIEWS} />
      <FilterBar onReset={reset}>
        <SearchField label="Reference" value={filters.search} onChange={(v) => set("search", v)} placeholder="GRW…" />
        {view !== "review" && view !== "failed" && <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={optionsOf(REWARD_STATUSES, (s) => labelize(s.toLowerCase()))} className="w-36" />}
        <SelectField label="Type" value={filters.kind} onChange={(v) => set("kind", v)} options={optionsOf(REWARD_KINDS, (k) => REWARD_KIND_LABEL[k])} />
        <IdField label="Campaign ID" value={filters.campaign_id} onChange={(v) => set("campaign_id", v)} />
        <IdField label="Customer ID" value={filters.user_id} onChange={(v) => set("user_id", v)} />
        <DateRangeFields from={filters.start_date} to={filters.end_date} onChange={(k, v) => set(k === "from" ? "start_date" : "end_date", v)} />
      </FilterBar>
      <Panel>
        <DataTable columns={rewardColumns} rows={list.data?.data ?? []} rowKey={(r) => r.id} loading={list.loading} error={list.error} empty={view === "review" ? "Nothing is waiting for review." : "No rewards match these filters."} onRowClick={setOpen} />
        <Pager meta={list.data} onPage={setPage} />
      </Panel>
      {open && (
        <RewardModal
          reward={open}
          onClose={() => setOpen(null)}
          onDone={(result) => {
            setOpen(null);
            setNotice(result);
            list.reload();
          }}
        />
      )}
    </>
  );
}

/** Ids are digits only: the server fails on anything else. */
function IdField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <TextField label={label} value={value} onChange={(v) => onChange(v.replace(/\D/g, ""))} className="w-28" />;
}
