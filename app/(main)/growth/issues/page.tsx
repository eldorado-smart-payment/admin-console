"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { DateRangeFields } from "@/components/finance/Report";
import { PersonLink, optionsOf, useUrlFilters, useWrite } from "@/components/growth/parts";
import {
  Alert, DataTable, DetailGrid, Field, FilterBar, Loading, Modal, NoticeBar, PageHeader, Pager, Panel, SelectField, Tag, TextField, btnLink, btnPrimary, btnSecondary, inputCls, type Column, type Notice,
} from "@/components/ui/kit";
import { formatDateTime, labelize } from "@/lib/format";
import { ISSUE_STATUSES, ISSUE_TYPES, listIssues, updateIssue, type Issue } from "@/lib/growthApi";
import { useApi } from "@/lib/useApi";

const TYPE_LABEL: Record<string, string> = {
  missing_reward: "Missing reward",
  wrong_amount: "Wrong reward amount",
  settlement: "Reward not paid",
  referral: "Referral not counted",
  challenge: "Wrong challenge progress",
  leaderboard: "Leaderboard problem",
  other: "Other",
};
const TONE = { open: "blue", in_review: "amber", resolved: "green", rejected: "red" } as const;

const columns: Column<Issue>[] = [
  { key: "customer", header: "Customer", render: (i) => <PersonLink person={i.customer} /> },
  { key: "type", header: "Issue", render: (i) => <div className="max-w-96"><p className="font-bold">{TYPE_LABEL[i.type] ?? labelize(i.type)}</p><p className="text-[12px] text-outline truncate">{i.message}</p></div> },
  { key: "status", header: "Status", render: (i) => <Tag tone={TONE[i.status]} value={i.status} /> },
  { key: "handled_by", header: "Handled by", render: (i) => i.handled_by?.name || <span className="text-outline">—</span> },
  { key: "created_at", header: "Reported", className: "whitespace-nowrap", render: (i) => formatDateTime(i.created_at) },
];

export default function IssuesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Issues />
    </Suspense>
  );
}

function Issues() {
  const { filters, set, reset, page, setPage } = useUrlFilters({ status: "", type: "", campaign_id: "", user_id: "", start_date: "", end_date: "" });
  const query = { ...filters, page, page_size: 25 };
  const list = useApi(() => listIssues(query), `growth-issues:${JSON.stringify(query)}`);
  const [open, setOpen] = useState<Issue | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  return (
    <>
      <PageHeader crumbs={["Growth Hub", "Customer issues"]} title="Customer issues" description="Problems customers reported from the Growth Hub in the app." />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={ISSUE_STATUSES} />
        <SelectField label="Type" value={filters.type} onChange={(v) => set("type", v)} options={optionsOf(ISSUE_TYPES, (t) => TYPE_LABEL[t])} />
        <TextField label="Campaign ID" value={filters.campaign_id} onChange={(v) => set("campaign_id", v.replace(/\D/g, ""))} className="w-28" />
        <TextField label="Customer ID" value={filters.user_id} onChange={(v) => set("user_id", v.replace(/\D/g, ""))} className="w-28" />
        <DateRangeFields from={filters.start_date} to={filters.end_date} onChange={(k, v) => set(k === "from" ? "start_date" : "end_date", v)} />
      </FilterBar>
      <Panel>
        <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(i) => i.id} loading={list.loading} error={list.error} empty="No issues match these filters." onRowClick={setOpen} />
        <Pager meta={list.data} onPage={setPage} />
      </Panel>
      {open && <IssueModal issue={open} onClose={() => setOpen(null)} onDone={(text) => { setOpen(null); setNotice({ tone: "success", text }); list.reload(); }} />}
    </>
  );
}

function IssueModal({ issue: i, onClose, onDone }: { issue: Issue; onClose: () => void; onDone: (text: string) => void }) {
  const [status, setStatus] = useState<string>(i.status);
  const [resolution, setResolution] = useState(i.resolution);
  const { busy, error, run } = useWrite();
  const closing = status === "resolved" || status === "rejected";
  const changed = status !== i.status || resolution.trim() !== i.resolution;
  const save = async () => {
    if (await run(() => updateIssue(i.id, { status, resolution: resolution.trim() }), "Couldn't update the issue")) {
      onDone(closing ? "Issue updated, and the customer was notified." : "Issue updated.");
    }
  };
  return (
    <Modal
      wide
      title={TYPE_LABEL[i.type] ?? labelize(i.type)}
      onClose={busy ? () => {} : onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Close</button>
          <button className={btnPrimary} onClick={save} disabled={busy || !changed || (closing && !resolution.trim())}>{busy ? "Saving…" : closing ? "Save and notify customer" : "Save"}</button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <p className="text-body-sm whitespace-pre-wrap p-3 rounded-lg bg-surface-container-low">{i.message}</p>
      <DetailGrid
        items={[
          { label: "Customer", value: <PersonLink person={i.customer} /> },
          { label: "Reported", value: formatDateTime(i.created_at) },
          { label: "Handled by", value: i.handled_by?.name },
          { label: "Reward", value: i.reward ? <Link className={btnLink} href={`/growth/rewards?search=${encodeURIComponent(i.reward)}`}>{i.reward}</Link> : null },
          { label: "Campaign", value: i.campaign ? <Link className={btnLink} href={`/growth/campaigns/${i.campaign}`}>Open campaign</Link> : null },
        ]}
      />
      <SelectField label="Status" value={status} onChange={setStatus} options={ISSUE_STATUSES} placeholder={null} />
      <Field label="Resolution" hint={closing ? "Required. The customer is sent this text." : "Sent to the customer only when you resolve or reject the issue."}>
        <textarea className={`${inputCls} min-h-24`} value={resolution} onChange={(e) => setResolution(e.target.value)} maxLength={2000} />
      </Field>
    </Modal>
  );
}
