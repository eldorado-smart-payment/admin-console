"use client";

/**
 * 9PSB remittance to the merchant settlement account (contract §7, reports/remittance/).
 * Each completed 9PSB transfer carries Eldorado's ₦9.25, which 9PSB pays into the
 * settlement account. Per day: what is due (from our journal), what was received
 * (from the account's 9PSB statement), and the account's balance before and after.
 */
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, DetailGrid, ExportButtons, Field, Loading, Modal, Panel, StatCard, Tag, btnPrimary, btnSecondary, inputCls, type Column,
} from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage, formatCount, formatDateTime, formatMoney, labelize, toNumber } from "@/lib/format";
import {
  REMITTANCE_PATH, captureRemittanceDay, exportFile, getRemittance, type DateRange, type RemittanceDay, type RemittanceReport, type RemittanceStatus,
} from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

const num = (v: unknown) => toNumber(v) ?? 0;

const STATUS: Record<RemittanceStatus, { label: string; tone: "green" | "amber" | "blue" | "grey" }> = {
  matched: { label: "Matched", tone: "green" },
  short: { label: "Short", tone: "amber" },
  over: { label: "Over", tone: "blue" },
  not_captured: { label: "Not captured", tone: "grey" },
};

export function RemittanceStatusTag({ status }: { status: RemittanceStatus }) {
  const s = STATUS[status] ?? { label: status, tone: "grey" as const };
  return <Tag tone={s.tone}>{s.label}</Tag>;
}

/** Variance in colour: short in red, over in blue, nothing when not captured. */
function Variance({ value }: { value: unknown }) {
  if (value === null || value === undefined) return <span className="text-outline">—</span>;
  const v = num(value);
  const cls = Math.abs(v) < 0.01 ? "text-outline" : v < 0 ? "text-error font-bold" : "text-[#0369a1] font-bold";
  return <span className={cls}>{v > 0 ? "+" : v < 0 ? "−" : ""}{formatMoney(Math.abs(v))}</span>;
}

/** Anything about a day an auditor must not miss. */
function dayFlags(d: RemittanceDay): string[] {
  const flags: string[] = [];
  const acct = d.settlement_account;
  if (acct?.status === "failed") flags.push(`Couldn't read 9PSB: ${acct.error || "unknown error"}`);
  if (num(d.provider_fee_mismatch_count) > 0) flags.push(`${formatCount(d.provider_fee_mismatch_count)} transfer${d.provider_fee_mismatch_count === 1 ? "" : "s"} where 9PSB reported a charge other than ₦10.75`);
  if (acct?.statement_truncated) flags.push("Statement hit 9PSB's 10,000-row limit: figures may be low");
  if (acct && Math.abs(num(acct.continuity_gap)) >= 0.01) flags.push(`Opening balance is ${formatMoney(acct.continuity_gap)} off the day before's closing`);
  if (acct && num(acct.debits_count) > 0) flags.push(`${formatCount(acct.debits_count)} debit${acct.debits_count === 1 ? "" : "s"} (${formatMoney(acct.debits_amount)}) left the account`);
  return flags;
}

const dayColumns: Column<RemittanceDay>[] = [
  { key: "date", header: "Day", className: "whitespace-nowrap font-bold text-primary", render: (d) => d.date, sortValue: (d) => d.date },
  {
    key: "count",
    header: "Transfers",
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (d) => (
      <div>
        <p>{formatCount(d.count)}</p>
        <p className="text-[10px] text-outline">{formatCount(d.with_stamp_duty_count)} with stamp duty</p>
      </div>
    ),
    sortValue: (d) => num(d.count),
  },
  {
    key: "fees",
    header: "Fees: 9PSB + ours",
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (d) => (
      <div>
        <p>{formatMoney(d.customer_fee)}</p>
        <p className="text-[10px] text-outline">{formatMoney(d.provider_fee)} + {formatMoney(d.eldorado_fee)}</p>
      </div>
    ),
  },
  { key: "stamp_duty", header: "Stamp duty", align: "right", className: "tabular-nums whitespace-nowrap", render: (d) => formatMoney(d.stamp_duty) },
  { key: "due", header: "Due", align: "right", className: "tabular-nums whitespace-nowrap font-bold", render: (d) => formatMoney(d.remittance.due), sortValue: (d) => num(d.remittance.due) },
  {
    key: "received",
    header: "Received",
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (d) =>
      d.remittance.received === null ? (
        <span className="text-outline">—</span>
      ) : (
        <div>
          <p className="font-bold">{formatMoney(d.remittance.received)}</p>
          <p className={`text-[10px] ${num(d.remittance.fee_credits_count) !== num(d.count) ? "text-[#B26A00] font-bold" : "text-outline"}`}>
            {formatCount(d.remittance.fee_credits_count)} × ₦9.25 for {formatCount(d.count)}
          </p>
        </div>
      ),
  },
  { key: "variance", header: "Variance", align: "right", className: "tabular-nums whitespace-nowrap", render: (d) => <Variance value={d.remittance.variance} />, sortValue: (d) => num(d.remittance.variance) },
  { key: "status", header: "Status", render: (d) => <RemittanceStatusTag status={d.remittance.status} />, sortValue: (d) => d.remittance.status },
  {
    key: "balance",
    header: "Account: open → close",
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (d) =>
      d.settlement_account?.status === "captured" ? (
        <span>{formatMoney(d.settlement_account.opening_balance)} → <b>{formatMoney(d.settlement_account.closing_balance)}</b></span>
      ) : (
        <span className="text-outline">—</span>
      ),
  },
  {
    key: "flags",
    header: "",
    render: (d) => {
      const flags = dayFlags(d);
      return flags.length ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#B26A00]" title={flags.join("\n")}>
          <Icon name="warning" className="text-[14px]" /> {flags.length}
        </span>
      ) : null;
    },
  },
];

/** The remittance report for a date range: totals, checks and one row per day. */
export function Remittance({ range }: { range: DateRange }) {
  const { data, setData, loading, error, reload } = useApi(() => getRemittance(range), `remittance:${JSON.stringify(range)}`);
  const [open, setOpen] = useState<RemittanceDay | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error" | "warning"; text: string } | null>(null);

  /** Put a freshly captured day into the report without reloading it all. */
  const applyDay = (day: RemittanceDay) => {
    setData((r) => (r ? { ...r, days: r.days.map((d) => (d.date === day.date ? day : d)) } : r));
    setOpen((o) => (o && o.date === day.date ? day : o));
    reload(); // the totals and balances change too
  };

  if (loading && !data) return <Loading label="Loading remittance..." />;
  if (error && !data) return <Alert tone="error">{error}</Alert>;
  if (!data) return null;

  return (
    <div className={`space-y-4 ${loading ? "opacity-70" : ""}`}>
      {notice && <Alert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Alert>}
      <Totals r={data} />
      <Checks r={data} />

      <Panel
        title={`Day by day (${formatCount(data.days.length)})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button className={btnSecondary} onClick={() => setCapturing(true)}>
              <Icon name="download_for_offline" className="text-[16px]" /> Capture a day
            </button>
            <ExportButtons onExport={(fmt) => exportFile(REMITTANCE_PATH, range, fmt, "9psb-remittance")} />
          </div>
        }
      >
        <DataTable columns={dayColumns} rows={data.days} rowKey={(d) => d.date} empty="No days in this period." onRowClick={setOpen} />
      </Panel>
      <p className="text-[11px] text-outline">
        A transfer counts on the day it was made, and 9PSB credits each ₦9.25 as the transfer completes. One made just before midnight can be
        credited after it, so a small &ldquo;short&rdquo; one day and &ldquo;over&rdquo; the next can be timing, not a loss. Days are read from 9PSB every night at 00:10.
      </p>

      {open && <DayModal day={open} onClose={() => setOpen(null)} onCaptured={applyDay} onNotice={setNotice} onRefresh={reload} />}
      {capturing && (
        <CaptureModal
          onClose={() => setCapturing(false)}
          onCaptured={(day) => {
            setCapturing(false);
            applyDay(day);
          }}
          onNotice={setNotice}
          onRefresh={reload}
        />
      )}
    </div>
  );
}

function Totals({ r }: { r: RemittanceReport }) {
  const t = r.totals;
  const variance = t.variance === null || t.variance === undefined ? null : num(t.variance);
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <StatCard
        label="Due from 9PSB"
        value={formatMoney(t.remittance_due)}
        sub={`${formatCount(t.count)} transfers × ${formatMoney(r.rates.eldorado_fee)}`}
      />
      <StatCard
        label="Received"
        value={t.received === null ? "—" : formatMoney(t.received)}
        sub={`${formatCount(t.days_captured)} of ${formatCount(r.days.length)} days captured`}
        tone={t.days_captured < r.days.length ? "warn" : undefined}
      />
      <StatCard
        label="Variance"
        value={variance === null ? "—" : <Variance value={variance} />}
        sub={`${formatCount(t.days_short)} day${t.days_short === 1 ? "" : "s"} short · ${formatCount(t.days_over)} over`}
        tone={variance === null ? undefined : variance < -0.005 ? "bad" : Math.abs(variance) < 0.01 ? "good" : "warn"}
      />
      <StatCard
        label="Settlement account"
        value={r.closing_balance === null ? "—" : formatMoney(r.closing_balance)}
        sub={r.opening_balance === null ? `Account ${r.settlement_account}` : `From ${formatMoney(r.opening_balance)} · ${r.settlement_account}`}
      />
      <p className="col-span-full text-[11px] text-on-surface-variant">
        Each transfer: fee {formatMoney(r.rates.transfer_fee)} = 9PSB&apos;s {formatMoney(r.rates.provider_fee)} + ours {formatMoney(r.rates.eldorado_fee)}, which 9PSB remits.
        Stamp duty of {formatMoney(r.rates.stamp_duty)} on transfers of {formatMoney(r.rates.stamp_duty_threshold)} or more goes to the government, not to us
        ({formatMoney(t.stamp_duty)} in this period).
      </p>
    </div>
  );
}

function Checks({ r }: { r: RemittanceReport }) {
  const flagged = r.days.filter((d) => dayFlags(d).length > 0);
  const notCaptured = r.days.filter((d) => d.remittance.status === "not_captured").length;
  if (!flagged.length && !notCaptured) return null;
  return (
    <Alert tone="warning">
      {notCaptured > 0 && (
        <p>
          {formatCount(notCaptured)} day{notCaptured === 1 ? " hasn't" : "s haven't"} been read from 9PSB yet. Use <b>Capture a day</b>, or wait for tonight&apos;s run.
        </p>
      )}
      {flagged.length > 0 && <p>{formatCount(flagged.length)} day{flagged.length === 1 ? " needs" : "s need"} a look ({flagged.map((d) => d.date).join(", ")}). Open a day for details.</p>}
    </Alert>
  );
}

function captureError(err: unknown) {
  if (err instanceof ApiError && err.status === 403) return "Capturing needs the manage financial audit permission.";
  if (err instanceof ApiError && err.status === 502) return `9PSB couldn't be read: ${err.message}. The day is saved as failed; try again later.`;
  return errorMessage(err, "Couldn't capture the day");
}

/** A 502 still stores the day (as failed), so the report should show it. */
const storedAnyway = (err: unknown) => err instanceof ApiError && err.status === 502;

function DayModal({ day, onClose, onCaptured, onNotice, onRefresh }: {
  day: RemittanceDay;
  onClose: () => void;
  onCaptured: (d: RemittanceDay) => void;
  onNotice: (n: { tone: "success" | "error" | "warning"; text: string }) => void;
  onRefresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const acct = day.settlement_account;
  const flags = dayFlags(day);
  const capture = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await captureRemittanceDay(day.date);
      onCaptured(res.data);
      onNotice({ tone: "success", text: `${day.date}: ${res.message || "Settlement account captured"}.` });
    } catch (err) {
      setError(captureError(err));
      if (storedAnyway(err)) onRefresh();
    }
    setBusy(false);
  };
  return (
    <Modal
      wide
      title={<span className="flex items-center gap-2">{day.date} <RemittanceStatusTag status={day.remittance.status} /></span>}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Close</button>
          <button className={btnPrimary} disabled={busy} onClick={capture}>
            <Icon name="download_for_offline" className="text-[16px]" /> {busy ? "Reading 9PSB…" : acct ? "Capture again" : "Capture now"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {flags.length > 0 && (
          <Alert tone="warning">
            <ul className="list-disc pl-4">{flags.map((f) => <li key={f}>{f}</li>)}</ul>
          </Alert>
        )}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard label="Due" value={formatMoney(day.remittance.due)} sub={`${formatCount(day.count)} transfers`} />
          <StatCard
            label="Received"
            value={day.remittance.received === null ? "—" : formatMoney(day.remittance.received)}
            sub={day.remittance.fee_credits_count === null ? "Not captured" : `${formatCount(day.remittance.fee_credits_count)} credits of ₦9.25`}
          />
          <StatCard label="Variance" value={<Variance value={day.remittance.variance} />} />
          <StatCard label="Stamp duty" value={formatMoney(day.stamp_duty)} sub={`${formatCount(day.with_stamp_duty_count)} transfers · to government`} />
        </div>

        <div>
          <p className="text-[12px] font-bold text-primary mb-1">By channel</p>
          <DataTable
            columns={[
              { key: "channel", header: "Channel", className: "font-bold", render: (c) => labelize(c.channel) },
              { key: "count", header: "Transfers", align: "right", className: "tabular-nums", render: (c) => formatCount(c.count) },
              { key: "amount", header: "Amount", align: "right", className: "tabular-nums", render: (c) => formatMoney(c.amount) },
              { key: "customer_fee", header: "Fees", align: "right", className: "tabular-nums", render: (c) => formatMoney(c.customer_fee) },
              { key: "provider_fee", header: "9PSB", align: "right", className: "tabular-nums", render: (c) => formatMoney(c.provider_fee) },
              { key: "remittance_due", header: "Due to us", align: "right", className: "tabular-nums font-bold", render: (c) => formatMoney(c.remittance_due) },
            ]}
            rows={day.by_channel}
            rowKey={(c) => c.channel}
            empty="No transfers."
          />
        </div>

        <div>
          <p className="text-[12px] font-bold text-primary">Settlement account {acct?.number ?? ""}</p>
          {acct ? (
            <DetailGrid
              items={[
                { label: "Opening balance", value: formatMoney(acct.opening_balance) },
                { label: "Credits", value: `${formatMoney(acct.credits_amount)} (${formatCount(acct.credits_count)})` },
                { label: "of which ₦9.25 fee credits", value: `${formatMoney(acct.fee_credits_amount)} (${formatCount(acct.fee_credits_count)})` },
                { label: "Debits", value: `${formatMoney(acct.debits_amount)} (${formatCount(acct.debits_count)})` },
                { label: "Closing balance", value: <b>{formatMoney(acct.closing_balance)}</b> },
                { label: "Gap from the day before", value: acct.continuity_gap === null ? "—" : <Variance value={acct.continuity_gap} /> },
                { label: "Read from 9PSB", value: acct.captured_at ? formatDateTime(acct.captured_at) : "—" },
                { label: "Status", value: acct.status === "failed" ? <span className="text-error font-bold">Failed: {acct.error}</span> : "Captured" },
              ]}
            />
          ) : (
            <p className="text-body-sm text-on-surface-variant py-2">Not read from 9PSB yet. It is read every night at 00:10, or now with <b>Capture now</b>.</p>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** A day as YYYY-MM-DD in local time (1 = yesterday, the capture endpoint's default). */
function localDay(daysAgo: number) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function CaptureModal({ onClose, onCaptured, onNotice, onRefresh }: {
  onClose: () => void;
  onCaptured: (d: RemittanceDay) => void;
  onNotice: (n: { tone: "success" | "error" | "warning"; text: string }) => void;
  onRefresh: () => void;
}) {
  const [date, setDate] = useState(() => localDay(1));
  const [today] = useState(() => localDay(0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const capture = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await captureRemittanceDay(date);
      onCaptured(res.data);
      onNotice({ tone: "success", text: `${date}: ${res.message || "Settlement account captured"}.` });
    } catch (err) {
      setError(captureError(err));
      if (storedAnyway(err)) onRefresh();
    }
    setBusy(false);
  };
  return (
    <Modal
      title="Capture a day from 9PSB"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={busy || !date} onClick={capture}>{busy ? "Reading 9PSB…" : "Capture"}</button>
        </>
      }
    >
      <div className="space-y-3 text-body-sm">
        <p className="text-on-surface-variant">
          Reads the settlement account&apos;s statement and balance for the day and stores them, replacing anything captured before. Today gives the balance so far.
        </p>
        <Field label="Day">
          <input type="date" className={inputCls} value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
      </div>
    </Modal>
  );
}
