"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PreviewPane, ProgressBar, SendBroadcastModal, TestEmailModal, TimelineChart, formatDuration } from "@/components/email/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, DetailGrid, FilterBar, Loading, NoticeBar, PageHeader, Pager, Panel, SearchField, SelectField,
  StatCard, Tag, btnDanger, btnPrimary, btnSecondary, type Column, type Notice,
} from "@/components/ui/kit";
import { errorMessage, formatCount, formatDateTime, formatPercent, labelize } from "@/lib/format";
import {
  DELIVERY_FILTERS, RECIPIENT_STATUSES, cancelBroadcast, deleteBroadcast, getBroadcast, getBroadcastStats,
  getBroadcastSummary, getBroadcastTimeline, listBroadcastRecipients, previewBroadcast, retryFailedBroadcast,
  type BroadcastRecipient, type BroadcastStats,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const POLL_MS = 5000;

/** AWS may pause sending for the whole account above 5% bounces or 0.1% complaints. */
const BOUNCE_LIMIT = 5;
const COMPLAINT_LIMIT = 0.1;

export default function BroadcastPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const broadcast = useApi(() => getBroadcast(id), `broadcast:${id}`);
  const b = broadcast.data;
  const [tab, setTab] = useState<"overview" | "recipients" | "email">("overview");
  const [notice, setNotice] = useState<Notice>(null);
  const [testing, setTesting] = useState(false);
  const [sendDialog, setSendDialog] = useState<{ warnings: string[]; audience: number | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const isDraft = b?.status === "draft";
  const stats = useApi(() => getBroadcastStats(id), b && !isDraft ? `broadcast-stats:${id}` : null);
  const status = stats.data?.status ?? b?.status;
  const sending = status === "sending";

  // Poll while the broadcast is going out.
  const { reload: reloadStats } = stats;
  const { reload: reloadBroadcast } = broadcast;
  useEffect(() => {
    if (!sending) return;
    const t = setInterval(reloadStats, POLL_MS);
    return () => clearInterval(t);
  }, [sending, reloadStats]);
  // Refresh the header once it stops sending.
  const [lastStatus, setLastStatus] = useState(status);
  if (status !== lastStatus) {
    setLastStatus(status);
    if (lastStatus === "sending" && b && status !== b.status) reloadBroadcast();
  }

  if (broadcast.error && !b) return <Alert tone="error">{broadcast.error}</Alert>;
  if (!b) return <Loading label="Loading email..." />;

  const run = async (name: string, fn: () => Promise<string>) => {
    setBusy(name);
    setNotice(null);
    try {
      setNotice({ tone: "success", text: await fn() });
      reloadBroadcast();
      reloadStats();
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  };

  const openSend = async () => {
    setBusy("send");
    try {
      const [pv, summary] = await Promise.all([previewBroadcast(b.id), getBroadcastSummary(1).catch(() => null)]);
      setSendDialog({ warnings: pv.warnings, audience: summary?.audience.subscribed ?? null });
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  };

  const failed = stats.data?.recipients.failed ?? b.failed_count;

  return (
    <>
      <PageHeader
        crumbs={["Notifications", "Email broadcasts", `#${b.id}`]}
        title={<span className="flex flex-wrap items-center gap-2 break-words">{b.subject} <Tag value={status} /></span>}
        description={
          b.send_started_at
            ? `Sent by ${b.sent_by?.name || b.sent_by?.email || "—"} on ${formatDateTime(b.send_started_at)}`
            : `Created by ${b.created_by?.name || b.created_by?.email || "—"} · last edited ${formatDateTime(b.updated_at)}`
        }
        actions={
          <>
            <Link href="/notifications/emails" className={btnSecondary}><Icon name="arrow_back" className="text-[16px]" /> All emails</Link>
            {isDraft && (
              <>
                <Link href={`/notifications/emails/${b.id}/edit`} className={btnSecondary}><Icon name="edit" className="text-[16px]" /> Edit</Link>
                <button className={btnSecondary} onClick={() => setTesting(true)}><Icon name="outgoing_mail" className="text-[16px]" /> Send test</button>
                <button className={btnPrimary} disabled={busy === "send"} onClick={openSend}><Icon name="send" className="text-[16px]" /> Send…</button>
                <button
                  className={btnDanger}
                  aria-label="Delete draft"
                  disabled={busy === "delete"}
                  onClick={async () => {
                    if (!window.confirm(`Delete the draft "${b.subject}"?`)) return;
                    setBusy("delete");
                    try {
                      await deleteBroadcast(b.id);
                      router.push("/notifications/emails");
                    } catch (err) {
                      setNotice({ tone: "error", text: errorMessage(err) });
                      setBusy(null);
                    }
                  }}
                >
                  <Icon name="delete" className="text-[16px]" />
                </button>
              </>
            )}
            {(status === "sent" || status === "sending") && failed > 0 && (
              <button
                className={btnSecondary}
                disabled={busy === "retry"}
                onClick={() => run("retry", async () => (await retryFailedBroadcast(b.id)).message)}
              >
                <Icon name="replay" className="text-[16px]" /> {busy === "retry" ? "Retrying…" : `Retry ${formatCount(failed)} failed`}
              </button>
            )}
            {sending && (
              <button
                className={btnDanger}
                disabled={busy === "cancel"}
                onClick={() => {
                  if (!window.confirm("Stop sending? Emails already sent stay sent; the rest are skipped. A broadcast can't be restarted.")) return;
                  run("cancel", async () => (await cancelBroadcast(b.id)).message);
                }}
              >
                <Icon name="cancel" className="text-[16px]" /> {busy === "cancel" ? "Cancelling…" : "Cancel sending"}
              </button>
            )}
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />

      {isDraft ? (
        <DraftPreview id={b.id} />
      ) : (
        <>
          <div className="flex gap-1 overflow-x-auto border-b border-outline-variant">
            {(["overview", "recipients", "email"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-3 py-2 text-body-sm whitespace-nowrap border-b-2 -mb-px ${tab === t ? "border-secondary text-primary font-bold" : "border-transparent text-on-surface-variant hover:text-primary"}`}
              >
                {t === "overview" ? "Overview" : t === "recipients" ? "Recipients" : "Email as sent"}
              </button>
            ))}
          </div>
          {tab === "overview" &&
            (stats.error && !stats.data ? (
              <Alert tone="error">{stats.error}</Alert>
            ) : !stats.data ? (
              <Loading label="Loading stats..." />
            ) : (
              <Overview id={b.id} s={stats.data} />
            ))}
          {tab === "recipients" && <Recipients id={b.id} eventsEnabled={stats.data?.events_enabled ?? true} />}
          {tab === "email" && <DraftPreview id={b.id} />}
        </>
      )}

      {testing && <TestEmailModal id={b.id} onClose={() => setTesting(false)} />}
      {sendDialog && (
        <SendBroadcastModal
          broadcast={b}
          audience={sendDialog.audience}
          warnings={sendDialog.warnings}
          onClose={() => setSendDialog(null)}
          onSent={() => {
            setSendDialog(null);
            reloadBroadcast();
          }}
        />
      )}
    </>
  );
}

function DraftPreview({ id }: { id: number }) {
  const { data, error } = useApi(() => previewBroadcast(id), `broadcast-preview:${id}`);
  if (error && !data) return <Alert tone="error">{error}</Alert>;
  if (!data) return <Loading label="Building the preview..." />;
  return (
    <Panel>
      <div className="p-3 sm:p-4"><PreviewPane preview={data} /></div>
    </Panel>
  );
}

function Overview({ id, s }: { id: number; s: BroadcastStats }) {
  const [interval, setInterval_] = useState<"" | "minute" | "hour">("");
  const timeline = useApi(
    () => getBroadcastTimeline(id, interval || undefined),
    // Re-fetch the chart as the send progresses, not on every poll.
    `broadcast-timeline:${id}:${interval}:${Math.floor(s.progress.processed / 500)}:${s.status}`,
  );
  const r = s.rates;
  const bounceClose = (r.bounce_rate ?? 0) >= BOUNCE_LIMIT * 0.6;
  const complaintClose = (r.complaint_rate ?? 0) >= COMPLAINT_LIMIT * 0.6;
  const sending = s.status === "sending";

  return (
    <div className="space-y-4 sm:space-y-6">
      {s.events_enabled && (bounceClose || complaintClose) && (
        <Alert tone={(r.bounce_rate ?? 0) >= BOUNCE_LIMIT || (r.complaint_rate ?? 0) >= COMPLAINT_LIMIT ? "error" : "warning"}>
          <b>Sending health:</b> bounce rate {formatPercent(r.bounce_rate)} (keep under {BOUNCE_LIMIT}%), complaint rate{" "}
          {formatPercent(r.complaint_rate)} (keep under {COMPLAINT_LIMIT}%). Above these, AWS may pause sending for the whole account,
          receipts and OTPs included.
        </Alert>
      )}
      {s.stuck.stalled && (
        <Alert tone="warning">
          Sending paused for {formatDuration(s.stuck.stalled_for_seconds)}, resuming automatically (the server restarts stalled broadcasts
          every 5 minutes). {formatCount(s.stuck.pending)} emails are waiting.
        </Alert>
      )}

      <Panel title={sending ? "Sending" : "Sending finished"}>
        <div className="p-4 space-y-3">
          {s.progress.preparing_recipients ? (
            <p className="text-body-sm text-on-surface-variant">Preparing the recipient list…</p>
          ) : (
            <>
              <div className="flex flex-wrap justify-between gap-2 text-body-sm">
                <span>
                  <b className="text-primary tabular-nums">{formatCount(s.progress.processed)}</b> of {formatCount(s.recipients.total)} processed
                </span>
                <span className="font-bold tabular-nums">{formatPercent(s.progress.percent)}</span>
              </div>
              <ProgressBar sent={s.recipients.sent} failed={s.recipients.failed} total={s.recipients.total} className="h-3" />
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-on-surface-variant">
                <span><span className="inline-block w-2 h-2 rounded-full bg-green-600 mr-1" />{formatCount(s.recipients.sent)} sent</span>
                <span><span className="inline-block w-2 h-2 rounded-full bg-error mr-1" />{formatCount(s.recipients.failed)} failed</span>
                <span>{formatCount(s.recipients.pending)} waiting</span>
                <span>{formatCount(s.recipients.skipped)} skipped</span>
              </div>
            </>
          )}
        </div>
        <DetailGrid
          items={[
            ...(sending
              ? [
                  { label: "Time left", value: s.speed.eta_seconds != null ? `about ${formatDuration(s.speed.eta_seconds)}` : "—" },
                  { label: "Current speed", value: s.speed.per_minute_last_5_minutes != null ? `${formatCount(Math.round(s.speed.per_minute_last_5_minutes))} / min` : "—" },
                  { label: "Last minute", value: formatCount(s.speed.last_minute) },
                ]
              : []),
            { label: "Average speed", value: s.speed.average_per_minute != null ? `${formatCount(Math.round(s.speed.average_per_minute))} / min` : "—" },
            { label: "Target", value: `${s.speed.configured_per_second} / second` },
            { label: "Duration", value: formatDuration(s.speed.duration_seconds) },
            { label: "Started", value: formatDateTime(s.speed.started_at) },
            { label: "Finished", value: formatDateTime(s.speed.finished_at) },
          ]}
        />
      </Panel>

      {s.events_enabled ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatCard label="Delivered" value={formatPercent(r.delivery_rate)} sub={`${formatCount(s.delivery.delivered)} emails`} />
            <StatCard label="Opened" value={formatPercent(r.open_rate)} sub={`${formatCount(s.engagement.opened)} people · approximate`} />
            <StatCard label="Clicked" value={formatPercent(r.click_rate)} sub={`${formatCount(s.engagement.clicked)} people · ${formatPercent(r.click_to_open_rate)} of opens`} />
            <StatCard
              label="Bounced"
              value={formatPercent(r.bounce_rate)}
              sub={`${formatCount(s.delivery.hard_bounced)} hard · ${formatCount(s.delivery.soft_bounced)} soft`}
              tone={(r.bounce_rate ?? 0) >= BOUNCE_LIMIT ? "bad" : bounceClose ? "warn" : undefined}
            />
            <StatCard
              label="Spam reports"
              value={formatPercent(r.complaint_rate)}
              sub={`${formatCount(s.delivery.complained)} people`}
              tone={(r.complaint_rate ?? 0) >= COMPLAINT_LIMIT ? "bad" : complaintClose ? "warn" : undefined}
            />
            <StatCard label="Unsubscribed" value={formatPercent(r.unsubscribe_rate)} sub={`${formatCount(s.engagement.unsubscribed)} people`} />
          </div>
          <p className="text-[11px] text-outline -mt-2">
            Opens are approximate (Apple Mail loads every email&apos;s images; other inboxes block them). Clicks are reliable. &quot;Delivered&quot;
            means the mail server accepted it, which may still be spam. Reports keep arriving for days.
          </p>
        </>
      ) : (
        <Alert tone="info">
          Delivery, open and click tracking is off (SES events aren&apos;t set up), so only sending figures are shown.
        </Alert>
      )}

      {(s.stuck.failed > 0 || s.stuck.delayed > 0 || (s.stuck.no_delivery_report ?? 0) > 0 || s.delivery.rejected > 0) && (
        <Panel title="Needs attention">
          <div className="p-4 space-y-2 text-body-sm">
            {s.stuck.failed > 0 && (
              <p><b className="text-error">{formatCount(s.stuck.failed)} failed:</b> SES refused them ({formatPercent(r.failure_rate)}). Use <b>Retry failed</b> above.</p>
            )}
            {s.stuck.delayed > 0 && <p><b>{formatCount(s.stuck.delayed)} delayed:</b> recipients&apos; servers are slow; SES keeps retrying for a few hours.</p>}
            {(s.stuck.no_delivery_report ?? 0) > 0 && (
              <p><b>{formatCount(s.stuck.no_delivery_report)} with no delivery report</b> after 30 minutes. A few is normal.</p>
            )}
            {s.delivery.rejected > 0 && <p><b>{formatCount(s.delivery.rejected)} rejected</b> by SES before sending.</p>}
          </div>
          {s.top_errors.length > 0 && (
            <DataTable
              columns={[
                { key: "error", header: "Error", render: (e) => <span className="break-words">{e.error}</span> },
                { key: "count", header: "Emails", align: "right", className: "tabular-nums", render: (e) => formatCount(e.count) },
              ]}
              rows={s.top_errors}
              rowKey={(e) => e.error}
            />
          )}
        </Panel>
      )}

      <Panel
        title="Over time"
        actions={
          <SelectField
            label="Interval"
            value={interval}
            onChange={(v) => setInterval_(v as "" | "minute" | "hour")}
            options={[{ value: "minute", label: "Per minute" }, { value: "hour", label: "Per hour" }]}
            placeholder="Automatic"
            className="w-36"
          />
        }
      >
        {timeline.error && !timeline.data ? (
          <div className="p-4"><Alert tone="error">{timeline.error}</Alert></div>
        ) : !timeline.data ? (
          <Loading />
        ) : (
          <>
            {timeline.data.truncated && (
              <div className="px-4 pt-3"><Alert tone="info">Showing the first 240 {timeline.data.interval}s. Switch to per hour to see it all.</Alert></div>
            )}
            <TimelineChart points={timeline.data.points} interval={timeline.data.interval} />
          </>
        )}
      </Panel>

      {s.events_enabled && (
        <Panel title="Top links">
          <DataTable
            columns={[
              {
                key: "link",
                header: "Link",
                render: (l) => (
                  <a href={l.link} target="_blank" rel="noopener noreferrer" className="text-secondary hover:underline break-all">{l.link}</a>
                ),
              },
              { key: "unique_clicks", header: "People", align: "right", className: "tabular-nums", render: (l) => formatCount(l.unique_clicks) },
              { key: "clicks", header: "Clicks", align: "right", className: "tabular-nums", render: (l) => formatCount(l.clicks) },
            ]}
            rows={s.top_links}
            rowKey={(l) => l.link}
            empty="No clicks yet."
          />
        </Panel>
      )}
    </div>
  );
}

function Recipients({ id, eventsEnabled }: { id: number; eventsEnabled: boolean }) {
  const { filters, set, reset, page, setPage } = useFilters({ status: "", delivery: "", search: "" });
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error } = useApi(() => listBroadcastRecipients(id, query), `recipients:${id}:${JSON.stringify(query)}`);

  const columns: Column<BroadcastRecipient>[] = [
    {
      key: "email",
      header: "Recipient",
      render: (r) => (
        <div className="min-w-40">
          <p className="font-bold break-all">{r.email}</p>
          {r.name && <p className="text-[12px] text-outline">{r.name}</p>}
        </div>
      ),
    },
    {
      key: "status",
      header: "Sending",
      render: (r) => (
        <div>
          <Tag value={r.status} />
          {r.sent_at && <p className="text-[11px] text-outline whitespace-nowrap mt-0.5">{formatDateTime(r.sent_at)}</p>}
        </div>
      ),
    },
    ...(eventsEnabled
      ? ([
          {
            key: "delivery",
            header: "Delivery",
            render: (r) => (
              <div>
                {r.delivery_status ? <Tag value={r.delivery_status} /> : <span className="text-outline text-[12px]">No report yet</span>}
                {r.bounce_type && <p className="text-[11px] text-outline mt-0.5">{labelize(r.bounce_type)} bounce</p>}
              </div>
            ),
          },
          {
            key: "engagement",
            header: "Opens / clicks",
            className: "whitespace-nowrap text-[12px]",
            render: (r) => (
              <div>
                <p>{r.open_count ? `${r.open_count} open${r.open_count === 1 ? "" : "s"}` : "Not opened"}</p>
                <p className={r.click_count ? "font-bold text-primary" : "text-outline"}>
                  {r.click_count ? `${r.click_count} click${r.click_count === 1 ? "" : "s"}` : "No clicks"}
                </p>
              </div>
            ),
          },
        ] as Column<BroadcastRecipient>[])
      : []),
    { key: "error", header: "Error", render: (r) => (r.error ? <span className="text-error text-[12px] break-words">{r.error}</span> : "—") },
    { key: "last_event_at", header: "Last activity", className: "whitespace-nowrap text-[12px]", render: (r) => formatDateTime(r.last_event_at ?? r.sent_at) },
  ];

  return (
    <>
      <FilterBar onReset={reset}>
        <SelectField label="Sending" value={filters.status} onChange={(v) => set("status", v)} options={RECIPIENT_STATUSES} className="w-36" />
        {eventsEnabled && (
          <SelectField
            label="Delivery"
            value={filters.delivery}
            onChange={(v) => set("delivery", v)}
            options={DELIVERY_FILTERS.map((d) => ({ value: d, label: d === "no_report" ? "No report yet" : labelize(d) }))}
            className="w-40"
          />
        )}
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Part of an email address" />
      </FilterBar>
      <Panel>
        <DataTable columns={columns} rows={data?.data ?? []} rowKey={(r) => r.id} loading={loading} error={error} empty="No recipients match these filters." />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}
