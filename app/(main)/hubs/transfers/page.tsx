"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DateRangeFields, PeriodNote } from "@/components/finance/Report";
import { RefCell, ReportedFee } from "@/components/finance/journal";
import { Remittance } from "@/components/finance/remittance";
import { ProviderExceptions } from "@/components/hubs/ProviderExceptions";
import {
  HeadlineCards, PendingFailedNote, Segments, UnknownFeeNote, economicsColumns, getEconomicsOrNull,
} from "@/components/hubs/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, DetailGrid, ExportButtons, FilterBar, Loading, PageHeader, Pager, Panel, SelectField, StatCard, Tag,
  btnSecondary, monthToDate, type Column,
} from "@/components/ui/kit";
import { errorMessage, formatDateTime, formatMoney } from "@/lib/format";
import {
  JOURNAL_PATH, P2P_ROUTES, exportFile, getNinePsbBalance, listJournal, type JournalEntry, type NinePsbBalance,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

type View = "overview" | "interbank" | "p2p" | "remittance" | "ninepsb" | "exceptions";

export default function TransfersHubPage() {
  const { filters, set, reset } = useFilters({ ...monthToDate() });
  const [view, setView] = useState<View>("overview");
  const econ = useApi(() => getEconomicsOrNull({ ...filters, provider: "9psb" }), `econ-9psb:${JSON.stringify(filters)}`);
  const t = econ.data?.transfers;

  return (
    <>
      <PageHeader
        crumbs={["Hubs", "Transfers Hub"]}
        title="Transfers Hub (9PSB)"
        description="Interbank and P2P transfers. Each bank transfer's ₦20 fee is 9PSB's ₦10.75 + our ₦9.25, which 9PSB remits to us. Stamp duty of ₦50 applies from ₦10,000: ₦10,000 + ₦20 + ₦50 = ₦10,070."
      />
      <FilterBar onReset={reset}>
        <DateRangeFields from={filters.from} to={filters.to} onChange={(k, v) => set(k, v)} />
      </FilterBar>

      {econ.error ? (
        <Alert tone="error">{econ.error}</Alert>
      ) : econ.data === null ? (
        <Alert tone="info">The headline figures need the <b>view financial audit</b> permission.</Alert>
      ) : !t ? (
        <Loading label="Loading figures..." />
      ) : (
        <>
          <HeadlineCards row={t.totals} providerLabel="9PSB fee" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              label="Fees charged"
              value={formatMoney(t.totals.customer_fee)}
              sub={`9PSB ${formatMoney(t.totals.provider_fee)} · ours ${formatMoney(t.totals.eldorado_fee)}`}
            />
            <StatCard
              label="Owed to us by 9PSB"
              value={formatMoney(t.totals.remittance_due)}
              sub={
                <button type="button" className="text-secondary font-bold hover:underline" onClick={() => setView("remittance")}>
                  Check what arrived →
                </button>
              }
            />
            <StatCard label="Stamp duty" value={formatMoney(t.totals.stamp_duty)} sub="Taken by 9PSB for the government, not ours" />
            <StatCard label="Agent commission" value={formatMoney(t.totals.agent_commission)} sub="Paid to POS agents" />
          </div>
          <UnknownFeeNote row={t.totals} />
          <PendingFailedNote row={t.totals} />
        </>
      )}
      <PeriodNote period={econ.data?.period} />

      <Segments<View>
        value={view}
        onChange={setView}
        options={[
          { value: "overview", label: "Interbank vs P2P" },
          { value: "interbank", label: "Interbank transfers" },
          { value: "p2p", label: "P2P transfers" },
          { value: "remittance", label: "Remittance" },
          { value: "ninepsb", label: "9PSB balance & statement" },
          { value: "exceptions", label: "Exceptions" },
        ]}
      />

      {view === "overview" &&
        (t ? (
          <>
            <Panel title="Interbank vs P2P">
              <DataTable
                columns={economicsColumns("kind", "Type", { stampDuty: true, agent: true, remittance: true })}
                rows={[
                  { ...t.interbank.totals, kind: "Interbank" },
                  { ...t.p2p.totals, kind: "P2P" },
                ]}
                rowKey={(r) => String(r.kind)}
                onRowClick={(r) => setView(r.kind === "P2P" ? "p2p" : "interbank")}
              />
            </Panel>
            <Panel title="P2P by route">
              <p className="px-4 pt-3 text-[12px] text-on-surface-variant">
                <b>9PSB</b>: the money moved at 9PSB, so there is a provider fee. <b>Internal ledger</b>: both customers are ours and only our books changed, so there is no provider fee.
              </p>
              <DataTable
                columns={economicsColumns("route", "Route", { stampDuty: true, remittance: true })}
                rows={t.p2p.by_route}
                rowKey={(r) => r.route}
                empty="No P2P transfers in this period."
              />
            </Panel>
          </>
        ) : (
          <Alert tone="info">The comparison comes from the economics report.</Alert>
        ))}

      {view === "interbank" && <Transfers dates={filters} channel="interbank_transfer" />}
      {view === "p2p" && <Transfers dates={filters} channel="p2p" />}
      {view === "remittance" && <Remittance range={filters} />}
      {view === "ninepsb" && <NinePsb />}
      {view === "exceptions" && <ProviderExceptions provider="9psb" />}
    </>
  );
}

const money = (key: keyof JournalEntry, header: string, bold = false): Column<JournalEntry> => ({
  key,
  header,
  align: "right",
  className: `tabular-nums whitespace-nowrap ${bold ? "font-bold" : ""}`,
  render: (e) => formatMoney(e[key]),
});

const transferColumns: Column<JournalEntry>[] = [
  { key: "occurred_at", header: "Occurred", className: "whitespace-nowrap", render: (e) => formatDateTime(e.occurred_at) },
  { key: "ref", header: "Reference", render: (e) => <RefCell entry={e} /> },
  { key: "user_email", header: "Customer", render: (e) => e.user_email ?? "—" },
  money("gross_amount", "Amount"),
  money("customer_paid", "Customer paid"),
  money("customer_fee", "Fee"),
  {
    key: "provider_cost",
    header: "9PSB's part",
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (e) => (
      <div>
        <p>{formatMoney(e.provider_cost)}</p>
        {e.reported_provider_fee != null && Math.abs(Number(e.reported_provider_fee) - Number(e.provider_cost)) >= 0.01 && (
          <p className="text-[10px]"><ReportedFee entry={e} /></p>
        )}
      </div>
    ),
  },
  money("eldorado_fee", "Our share"),
  money("stamp_duty", "Stamp duty"),
  money("agent_commission", "Agent comm."),
  money("net_profit", "Net profit", true),
  { key: "status", header: "Status", render: (e) => <Tag value={e.status} /> },
];

function Transfers({ dates, channel }: { dates: { from: string; to: string }; channel: "interbank_transfer" | "p2p" }) {
  const router = useRouter();
  const { filters, set, page, setPage } = useFilters({ category: "", status: "" });
  const base = { channel, date_from: dates.from, date_to: dates.to, ...filters };
  // P2P on the internal ledger never touches 9PSB, so only restrict interbank transfers to 9PSB.
  const query = { ...base, provider: channel === "interbank_transfer" ? "9psb" : undefined, page, page_size: 25 };
  const { data, loading, error } = useApi(() => listJournal(query), `hub-transfers:${JSON.stringify(query)}`);
  return (
    <>
      <FilterBar>
        {channel === "p2p" && (
          <SelectField
            label="Route"
            value={filters.category}
            onChange={(v) => set("category", v)}
            options={P2P_ROUTES.map((r) => ({ value: r, label: r === "9psb" ? "9PSB" : "Internal ledger" }))}
            className="w-44"
          />
        )}
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={["pending", "completed", "reversed", "failed"]} className="w-36" />
        <div className="ml-auto">
          <ExportButtons onExport={(fmt) => exportFile(JOURNAL_PATH, { ...base, provider: query.provider }, fmt, `transfers-${channel}`)} />
        </div>
      </FilterBar>
      <Panel>
        <DataTable
          columns={transferColumns}
          rows={data?.data ?? []}
          rowKey={(e) => e.id}
          loading={loading}
          error={error}
          empty="No transfers match."
          onRowClick={(e) => router.push(`/finance/journal/${e.id}`)}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
      <p className="text-[11px] text-outline">Open a transfer to see the recipient&apos;s bank, account number and name.</p>
    </>
  );
}

function NinePsb() {
  const [balance, setBalance] = useState<NinePsbBalance | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      setBalance(await getNinePsbBalance());
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  };
  return (
    <>
      <Panel
        title="Live float"
        actions={
          <button className={btnSecondary} disabled={busy} onClick={check}>
            <Icon name="refresh" className="text-[16px]" /> {busy ? "Checking…" : balance ? "Check again" : "Check balance"}
          </button>
        }
      >
        {error && <div className="p-4"><Alert tone="error">{error}</Alert></div>}
        {balance ? (
          <DetailGrid
            items={[
              { label: "Available balance", value: <b className="text-primary">{formatMoney(balance.available_balance)}</b> },
              { label: "Ledger balance", value: formatMoney(balance.ledger_balance) },
              { label: "Account", value: `${balance.name || "—"} · ${balance.account.number} (${balance.account.role})` },
              { label: "Status", value: balance.status || "—" },
            ]}
          />
        ) : (
          !error && <p className="p-4 text-body-sm text-on-surface-variant">Reads the balance live from 9PSB when you ask.</p>
        )}
      </Panel>
      <Panel title="9PSB statement">
        <div className="p-4 text-body-sm text-on-surface-variant space-y-2">
          <p>9PSB&apos;s own rows for a date range, matched against our records. A row with no match is one we have no record of.</p>
          <Link href="/finance/ninepsb" className={btnSecondary}>
            <Icon name="receipt_long" className="text-[16px]" /> Open the 9PSB statement
          </Link>
        </div>
      </Panel>
    </>
  );
}
