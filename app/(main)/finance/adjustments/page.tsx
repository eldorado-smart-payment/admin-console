"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AdjustWalletModal } from "@/components/finance/AdjustWalletModal";
import { Icon } from "@/components/ui/Icon";
import {
  BOOL_OPTIONS, DataTable, FilterBar, PageHeader, Pager, Panel, SearchField, SelectField, Tag, TextField, btnPrimary,
  type Column,
} from "@/components/ui/kit";
import { formatDateTime, formatMoney } from "@/lib/format";
import { ADJUSTMENT_STATUSES, ADJUSTMENT_TYPES, listWalletAdjustments, type WalletAdjustment } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const columns: Column<WalletAdjustment>[] = [
  { key: "created_at", header: "Created", className: "whitespace-nowrap", render: (a) => formatDateTime(a.created_at) },
  { key: "type", header: "Type", render: (a) => <Tag value={a.type} /> },
  {
    key: "account",
    header: "Account",
    render: (a) => (
      <div>
        <p className="font-mono">{a.account_number}</p>
        <p className="text-[12px] text-outline">{a.user_email ?? "No customer"}</p>
      </div>
    ),
  },
  { key: "amount", header: "Amount", align: "right", className: "tabular-nums font-bold", render: (a) => formatMoney(a.amount) },
  { key: "status", header: "Status", render: (a) => <Tag value={a.status} /> },
  {
    key: "ledger",
    header: "Ledger",
    render: (a) => (!a.update_ledger ? <span className="text-outline">Not requested</span> : <Tag tone={a.ledger_updated ? "green" : "amber"}>{a.ledger_updated ? "Posted" : "Not posted"}</Tag>),
  },
  { key: "reason", header: "Reason", render: (a) => <span className="line-clamp-2 max-w-[260px]" title={a.reason}>{a.reason}</span> },
  { key: "requested_by_email", header: "Requested by", render: (a) => a.requested_by_email ?? "—" },
];

export default function WalletAdjustmentsPage() {
  const router = useRouter();
  const { filters, set, reset, page, setPage } = useFilters({
    type: "",
    status: "",
    account_number: "",
    user: "",
    requested_by: "",
    update_ledger: "",
  });
  const [adjusting, setAdjusting] = useState(false);
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error, reload } = useApi(() => listWalletAdjustments(query), `adjustments:${JSON.stringify(query)}`);

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Wallet adjustments"]}
        title="Wallet adjustments"
        description="Manual credits and debits of customer wallets at 9PSB. Needs the adjust_provider_wallet permission."
        actions={
          <button className={btnPrimary} onClick={() => setAdjusting(true)}>
            <Icon name="currency_exchange" className="text-[18px]" /> New adjustment
          </button>
        }
      />
      <FilterBar onReset={reset}>
        <SelectField label="Type" value={filters.type} onChange={(v) => set("type", v)} options={ADJUSTMENT_TYPES} className="w-28" />
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={ADJUSTMENT_STATUSES} className="w-36" />
        <SearchField label="Account number" value={filters.account_number} onChange={(v) => set("account_number", v.trim())} className="w-44" />
        <TextField label="Customer ID" value={filters.user} onChange={(v) => set("user", v.trim())} className="w-28" />
        <TextField label="Staff ID" value={filters.requested_by} onChange={(v) => set("requested_by", v.trim())} className="w-28" />
        <SelectField label="Ledger update" value={filters.update_ledger} onChange={(v) => set("update_ledger", v)} options={BOOL_OPTIONS} className="w-32" />
      </FilterBar>
      <Panel>
        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(a) => a.id}
          loading={loading}
          error={error}
          empty="No wallet adjustments."
          onRowClick={(a) => router.push(`/finance/adjustments/${a.id}`)}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
      {adjusting && <AdjustWalletModal onClose={() => setAdjusting(false)} onDone={reload} />}
    </>
  );
}
