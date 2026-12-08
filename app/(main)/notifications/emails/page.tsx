"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ProgressBar } from "@/components/email/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, FilterBar, PageHeader, Pager, Panel, SearchField, SelectField, StatCard, Tag, btnPrimary,
  type Column,
} from "@/components/ui/kit";
import { formatCount, formatDateTime, formatPercent, labelize } from "@/lib/format";
import {
  BROADCAST_STATUSES, getBroadcastSummary, listBroadcasts, type BroadcastListItem,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const DAY_OPTIONS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "365", label: "Last 12 months" },
];

const columns: Column<BroadcastListItem>[] = [
  {
    key: "subject",
    header: "Email",
    render: (b) => (
      <div className="min-w-48 max-w-105">
        <p className="font-bold text-primary break-words">{b.subject || "(no subject)"}</p>
        {b.preheader && <p className="text-[12px] text-on-surface-variant truncate">{b.preheader}</p>}
      </div>
    ),
  },
  { key: "status", header: "Status", render: (b) => <Tag value={b.status} /> },
  {
    key: "progress",
    header: "Sent",
    render: (b) =>
      b.status === "draft" ? (
        <span className="text-outline">—</span>
      ) : (
        <div className="w-36">
          <ProgressBar sent={b.sent_count} failed={b.failed_count} total={b.total_recipients} />
          <p className="text-[11px] text-on-surface-variant tabular-nums mt-1">
            {formatCount(b.sent_count)} / {formatCount(b.total_recipients)}
            {b.failed_count > 0 && <span className="text-error"> · {formatCount(b.failed_count)} failed</span>}
          </p>
        </div>
      ),
  },
  {
    key: "who",
    header: "By",
    render: (b) => <span className="text-[12px]">{(b.sent_by ?? b.created_by)?.name || (b.sent_by ?? b.created_by)?.email || "—"}</span>,
  },
  {
    key: "when",
    header: "When",
    className: "whitespace-nowrap text-[12px]",
    render: (b) => (
      <div>
        <p>{formatDateTime(b.send_started_at ?? b.updated_at)}</p>
        <p className="text-outline">{b.send_started_at ? "Sent" : "Last edited"}</p>
      </div>
    ),
  },
];

export default function EmailHubPage() {
  const router = useRouter();
  const [days, setDays] = useState("30");
  const summary = useApi(() => getBroadcastSummary(Number(days)), `broadcast-summary:${days}`);
  const { filters, set, reset, page, setPage } = useFilters({ status: "", search: "" });
  const query = { ...filters, page, page_size: 20 };
  const { data, loading, error } = useApi(() => listBroadcasts(query), `broadcasts:${JSON.stringify(query)}`);

  const s = summary.data;
  const sources = s ? Object.entries(s.audience.unsubscribed_by_source).filter(([, n]) => n > 0) : [];

  return (
    <>
      <PageHeader
        crumbs={["Notifications", "Email broadcasts"]}
        title="Email broadcasts"
        description="Design an email, preview it, send yourself a test, then send it to every customer and follow delivery, opens and clicks."
        actions={
          <Link href="/notifications/emails/new" className={btnPrimary}>
            <Icon name="add" className="text-[16px]" /> New email
          </Link>
        }
      />

      <Panel
        title="Overview"
        actions={<SelectField label="Period" value={days} onChange={setDays} options={DAY_OPTIONS} placeholder={null} className="w-40" />}
      >
        {summary.error ? (
          <div className="p-4"><Alert tone="error">{summary.error}</Alert></div>
        ) : !s ? (
          <p className="p-6 text-center text-body-sm text-on-surface-variant">Loading…</p>
        ) : (
          <div className={`p-3 sm:p-4 space-y-4 ${summary.loading ? "opacity-60" : ""}`}>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <StatCard label="Audience" value={formatCount(s.audience.subscribed)} sub="Who the next email goes to" />
              <StatCard label="Emails sent" value={formatCount(s.emails.sent)} sub={`${formatCount(s.broadcasts.sent)} broadcast${s.broadcasts.sent === 1 ? "" : "s"}`} />
              {s.events_enabled ? (
                <>
                  <StatCard label="Delivered" value={formatPercent(s.emails.delivery_rate)} sub={`${formatCount(s.emails.delivered)} emails`} />
                  <StatCard label="Opened" value={formatPercent(s.emails.open_rate)} sub={`${formatCount(s.emails.opened)} people · approximate`} />
                  <StatCard label="Clicked" value={formatPercent(s.emails.click_rate)} sub={`${formatCount(s.emails.clicked)} people`} />
                  <StatCard
                    label="Bounced"
                    value={formatPercent(s.emails.bounce_rate)}
                    sub={`${formatCount(s.emails.bounced)} · ${formatCount(s.emails.complained)} spam reports`}
                    tone={Number(s.emails.bounce_rate) >= 4 ? "bad" : Number(s.emails.bounce_rate) >= 2 ? "warn" : undefined}
                  />
                </>
              ) : (
                <div className="col-span-2 md:col-span-1 lg:col-span-4">
                  <Alert tone="info">
                    Delivery, open and click tracking is off: SES events aren&apos;t set up yet (the backend team turns them on).
                    Sending still works.
                  </Alert>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-body-sm text-on-surface-variant">
              <span>
                <b className="text-primary">{formatCount(s.broadcasts.drafts)}</b> draft{s.broadcasts.drafts === 1 ? "" : "s"}
                {s.broadcasts.sending > 0 && <> · <b className="text-primary">{s.broadcasts.sending}</b> sending</>}
                {s.broadcasts.cancelled > 0 && <> · {s.broadcasts.cancelled} cancelled</>}
              </span>
              <span>
                <b className="text-primary">{formatCount(s.audience.unsubscribed)}</b> unsubscribed in total,{" "}
                {formatCount(s.audience.unsubscribed_in_period)} in this period
                {sources.length > 0 && <> ({sources.map(([k, n]) => `${labelize(k)} ${formatCount(n)}`).join(", ")})</>}
              </span>
            </div>
          </div>
        )}
      </Panel>

      <FilterBar onReset={reset}>
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={BROADCAST_STATUSES} className="w-36" />
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Subject" />
      </FilterBar>
      <Panel>
        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(b) => b.id}
          loading={loading}
          error={error}
          empty="No emails yet. Start with New email."
          onRowClick={(b) => router.push(b.status === "draft" ? `/notifications/emails/${b.id}/edit` : `/notifications/emails/${b.id}`)}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}
