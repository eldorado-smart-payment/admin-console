"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, ExportButtons, Field, JsonBlock, Loading, PageHeader, Panel, StatCard, Tag, TextField, btnPrimary,
  btnSecondary, inputCls,
} from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney } from "@/lib/format";
import { NINEPSB_TXN_PATH, exportFile, getNinePsbBalance, getNinePsbStatement } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

type Query = { account: string; from: string; to: string; limit: string };

export default function NinePsbPage() {
  const [kind, setKind] = useState<"operational" | "merchant" | "custom">("operational");
  const [custom, setCustom] = useState("");
  const [form, setForm] = useState({ from: "", to: "", limit: "500" });
  const [applied, setApplied] = useState<Query | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  const account = kind === "custom" ? custom.trim() : kind;
  const customInvalid = kind === "custom" && !/^\d{6,20}$/.test(custom.trim());

  // Guard inside the fetchers rather than with `applied!`: the React Compiler reads a closure's
  // dependencies (here `applied.account`) on every render, and `!` would let that crash while
  // nothing has been applied yet. useApi only calls them once the key is non-null anyway.
  const balance = useApi(() => (applied ? getNinePsbBalance(applied.account) : Promise.reject(new Error("No account"))), applied ? `bal:${applied.account}` : null);
  const statement = useApi(() => (applied ? getNinePsbStatement(applied) : Promise.reject(new Error("No account"))), applied ? `ninepsb-statement:${JSON.stringify(applied)}` : null);

  const load = (e: React.FormEvent) => {
    e.preventDefault();
    if (customInvalid) return;
    const next = { account, ...form };
    if (JSON.stringify(next) === JSON.stringify(applied)) {
      balance.reload();
      statement.reload();
    } else {
      setApplied(next);
    }
  };

  const s = statement.data;

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "9PSB live"]}
        title="9PSB live data"
        description="Read directly from 9PSB on every request; nothing is stored. Statements default to today and cover at most 92 days."
      />

      <form onSubmit={load} className="bg-white p-4 flex flex-wrap items-end gap-3 rounded-xl border border-outline-variant shadow-sm">
        <Field label="Account" className="w-44">
          <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="operational">Operational</option>
            <option value="merchant">Merchant settlement</option>
            <option value="custom">Other wallet…</option>
          </select>
        </Field>
        {kind === "custom" && (
          <Field label="Account number" className="w-44" hint={customInvalid && custom ? <span className="text-error">6–20 digits</span> : undefined}>
            <input className={inputCls} inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="1100000001" />
          </Field>
        )}
        <TextField label="From" type="date" value={form.from} onChange={(v) => setForm((f) => ({ ...f, from: v }))} className="w-40" />
        <TextField label="To" type="date" value={form.to} onChange={(v) => setForm((f) => ({ ...f, to: v }))} className="w-40" />
        <Field label="Limit" className="w-28" hint="Max 10,000">
          <input className={inputCls} type="number" min={1} max={10000} value={form.limit} onChange={(e) => setForm((f) => ({ ...f, limit: e.target.value }))} />
        </Field>
        <button type="submit" className={btnPrimary} disabled={customInvalid}>
          <Icon name="cloud_download" className="text-[18px]" /> {applied ? "Reload from 9PSB" : "Load from 9PSB"}
        </button>
      </form>

      {!applied && <Alert tone="info">Choose an account and press Load to query 9PSB.</Alert>}

      {applied && (
        <Panel title="Live balance">
          {balance.error ? (
            <div className="p-4"><Alert tone="error">{balance.error}</Alert></div>
          ) : balance.loading || !balance.data ? (
            <Loading label="Asking 9PSB…" />
          ) : (
            <div className="p-4 grid grid-cols-2 md:grid-cols-4 gap-3">
              <StatCard label="Available" value={formatMoney(balance.data.available_balance)} />
              <StatCard label="Ledger" value={formatMoney(balance.data.ledger_balance)} />
              <StatCard label="Account" value={<span className="font-mono text-body-lg">{balance.data.account.number}</span>} sub={balance.data.account.role} />
              <StatCard label="Name / status" value={<span className="text-body-lg">{balance.data.name || "—"}</span>} sub={<Tag value={balance.data.status} />} />
            </div>
          )}
        </Panel>
      )}

      {applied && (
        <Panel
          title="Statement"
          actions={
            <>
              {s && (
                <button className={btnSecondary} onClick={() => setShowRaw((v) => !v)}>
                  {showRaw ? "Hide" : "Show"} raw 9PSB rows
                </button>
              )}
              <ExportButtons onExport={(fmt) => exportFile(NINEPSB_TXN_PATH, applied, fmt, "9psb-statement")} />
            </>
          }
        >
          {statement.error ? (
            <div className="p-4"><Alert tone="error">{statement.error}</Alert></div>
          ) : statement.loading || !s ? (
            <Loading label="Fetching statement from 9PSB…" />
          ) : (
            <div className="space-y-3">
              <div className="p-4 pb-0 space-y-3">
                <p className="text-body-sm text-on-surface-variant">
                  {s.account.number} ({s.account.role}) · {s.period.from} to {s.period.to} · {formatCount(s.count)} rows
                </p>
                {s.truncated && (
                  <Alert tone="warning">
                    9PSB returned exactly {formatCount(s.limit)} rows, so there may be more. Raise the limit or narrow the dates.
                  </Alert>
                )}
                {s.parse_error && <Alert tone="error">Rows couldn&apos;t be normalised: {s.parse_error}. The raw rows are still available.</Alert>}
                {s.totals.unmatched_count > 0 && (
                  <Alert tone="warning">
                    {s.totals.unmatched_count} row{s.totals.unmatched_count === 1 ? "" : "s"} have no matching journal entry. These are worth investigating.
                  </Alert>
                )}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <StatCard label="Credits" value={formatMoney(s.totals.credit_amount)} sub={`${formatCount(s.totals.credit_count)} rows`} />
                  <StatCard label="Debits" value={formatMoney(s.totals.debit_amount)} sub={`${formatCount(s.totals.debit_count)} rows`} />
                  <StatCard label="Fees" value={formatMoney(s.totals.fees)} />
                  <StatCard label="Unmatched" value={formatCount(s.totals.unmatched_count)} tone={s.totals.unmatched_count > 0 ? "warn" : undefined} />
                  <StatCard label="Limit" value={formatCount(s.limit)} />
                </div>
              </div>
              <DataTable
                columns={[
                  { key: "txn_date", header: "Date", className: "whitespace-nowrap", render: (t) => formatDateTime(t.txn_date) },
                  { key: "provider_reference", header: "9PSB ref", render: (t) => <span className="font-mono text-[12px]">{t.provider_reference || "—"}</span> },
                  { key: "our_reference", header: "Our ref", render: (t) => <span className="font-mono text-[12px]">{t.our_reference || "—"}</span> },
                  { key: "direction", header: "Direction", render: (t) => <Tag value={t.direction} /> },
                  { key: "amount", header: "Amount", align: "right", className: "tabular-nums", render: (t) => formatMoney(t.amount) },
                  { key: "fee", header: "Fee", align: "right", className: "tabular-nums", render: (t) => formatMoney(t.fee) },
                  {
                    key: "matched",
                    header: "Journal",
                    render: (t) =>
                      t.matched_entry_id ? (
                        <Link href={`/finance/journal/${t.matched_entry_id}`} className="text-secondary font-bold hover:underline">
                          #{t.matched_entry_id}
                        </Link>
                      ) : (
                        <Tag tone="red">Unmatched</Tag>
                      ),
                  },
                ]}
                rows={s.transactions}
                rowKey={(t, i) => `${t.provider_reference}-${i}`}
                empty="No transactions in this period."
              />
              {showRaw && <JsonBlock value={s.raw} />}
            </div>
          )}
        </Panel>
      )}
    </>
  );
}
