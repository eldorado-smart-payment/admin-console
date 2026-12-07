"use client";

import Link from "next/link";
import { useState } from "react";
import { CustomerTierPanel, LIMIT_ROWS, limitText, tierLabel } from "@/components/tiers/CustomerTier";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, Loading, PageHeader, Pager, Panel, StatCard, btnPrimary, inputCls, type Column,
} from "@/components/ui/kit";
import { formatCount, formatMoney } from "@/lib/format";
import { listLockedAccounts, listTiers, type LockedAccount } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

export default function TiersPage() {
  const { data, error } = useApi(listTiers, "tiers");
  const [lookup, setLookup] = useState("");
  const [userId, setUserId] = useState<string | null>(null);

  return (
    <>
      <PageHeader
        crumbs={["Compliance", "Account tiers"]}
        title="Account tiers"
        description="CBN three-tier KYC limits. The figures are config values (TIER_<n>_*), so compliance can change them in Configuration without a deploy."
      />

      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : !data ? (
        <Loading label="Loading tiers..." />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {data.tiers.map((t) => (
              <StatCard key={t.tier} label={tierLabel(t.tier)} value={formatCount(t.customers)} sub="customers" />
            ))}
            <StatCard
              label="Locked for balance cap"
              value={formatCount(data.locked_for_balance_cap)}
              sub="Outgoing payments locked"
              tone={data.locked_for_balance_cap > 0 ? "warn" : undefined}
            />
          </div>
          {data.note && <Alert tone="info">{data.note}</Alert>}

          <Panel title="Limits">
            <div className="overflow-x-auto">
              <table className="w-full text-body-sm">
                <thead>
                  <tr className="text-[10px] uppercase text-outline text-left border-b border-outline-variant">
                    <th className="px-4 py-2 font-bold">Limit</th>
                    {data.tiers.map((t) => (
                      <th key={t.tier} className="px-4 py-2 font-bold text-right whitespace-nowrap">{tierLabel(t.tier)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {LIMIT_ROWS.map(({ key, label }) => (
                    <tr key={key} className="border-b border-outline-variant/40">
                      <td className="px-4 py-2 whitespace-nowrap">{label}</td>
                      {data.tiers.map((t) => (
                        <td key={t.tier} className="px-4 py-2 text-right tabular-nums whitespace-nowrap">{limitText(t.limits[key])}</td>
                      ))}
                    </tr>
                  ))}
                  <tr className="align-top">
                    <td className="px-4 py-2 font-bold">KYC needed</td>
                    {data.tiers.map((t) => (
                      <td key={t.tier} className="px-4 py-2 text-[12px] text-on-surface-variant min-w-40">
                        {t.requirements.length ? t.requirements.join("; ") : "KYC not started"}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="px-4 py-3 text-[11px] text-outline">
              Daily debits cover all outgoing money (bank transfers, P2P and bills), pending ones included, per Lagos calendar day.
              A credit that takes the balance over the cap locks outgoing payments until the customer upgrades or the balance falls.
            </p>
          </Panel>
        </>
      )}

      <Panel title="Look up a customer">
        <form
          className="p-4 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const id = lookup.trim();
            setUserId(id || null);
          }}
        >
          <label className="block w-full sm:w-56">
            <span className="block text-[10px] font-bold text-outline uppercase mb-1">Customer ID</span>
            <input className={inputCls} inputMode="numeric" value={lookup} onChange={(e) => setLookup(e.target.value.replace(/\D/g, ""))} placeholder="e.g. 1203" />
          </label>
          <button type="submit" className={btnPrimary} disabled={!lookup.trim()}>
            <Icon name="search" className="text-[16px]" /> Show tier
          </button>
          {userId && (
            <Link href={`/users/${userId}`} className="text-secondary font-bold text-label-md hover:underline">Open customer</Link>
          )}
        </form>
      </Panel>
      {userId && <CustomerTierPanel key={userId} userId={userId} />}

      <LockedAccounts onPick={(id) => {
        setLookup(String(id));
        setUserId(String(id));
      }} />
    </>
  );
}

const lockedColumns: Column<LockedAccount>[] = [
  { key: "user_id", header: "Customer", render: (r) => <span className="font-mono">#{r.user_id}</span> },
  { key: "email", header: "Email" },
  { key: "tier", header: "Tier", render: (r) => tierLabel(r.tier) },
  { key: "balance", header: "Balance", align: "right", className: "tabular-nums font-bold", render: (r) => formatMoney(r.balance) },
  { key: "balance_cap", header: "Cap", align: "right", className: "tabular-nums", render: (r) => limitText(r.balance_cap) },
];

function LockedAccounts({ onPick }: { onPick: (userId: number) => void }) {
  const { page, setPage } = useFilters({});
  const { data, loading, error } = useApi(() => listLockedAccounts({ page, page_size: 25 }), `tiers:locked:${page}`);
  return (
    <Panel title="Locked for exceeding the balance cap">
      <p className="px-4 pt-3 text-[12px] text-on-surface-variant">Largest balance first. Click a customer to see their tier and limits above.</p>
      <DataTable
        columns={lockedColumns}
        rows={data?.data ?? []}
        rowKey={(r) => r.user_id}
        loading={loading}
        error={error}
        empty="No accounts are locked for their balance cap."
        onRowClick={(r) => {
          onPick(r.user_id);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
      <Pager meta={data} onPage={setPage} />
    </Panel>
  );
}
