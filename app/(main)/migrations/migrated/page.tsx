"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { DateRangeFields } from "@/components/finance/Report";
import { Chips, orNull403 } from "@/components/hubs/parts";
import { HOW_LABEL, customerHref } from "@/components/migrations/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, FilterBar, Loading, PageHeader, Pager, Panel, SearchField, Tag, btnSecondary, type Column } from "@/components/ui/kit";
import { errorMessage, formatCount, formatDateTime, formatMoney, labelize } from "@/lib/format";
import { MIGRATED_HOW, downloadMigratedCsv, getMigrationSummary, listMigratedCustomers, type MigratedCustomer } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const HOW_TONE = { migration: "green", old_endpoint: "amber", new_account: "blue" } as const;

const columns: Column<MigratedCustomer>[] = [
  {
    key: "name",
    header: "Customer",
    render: (c) => (
      <div className="min-w-0">
        <p className="font-bold text-primary truncate">{c.name || c.email}</p>
        <p className="text-[11px] text-outline truncate">{c.email}{c.phone_number ? ` · ${c.phone_number}` : ""}</p>
      </div>
    ),
  },
  {
    key: "account_number",
    header: "New account",
    render: (c) => (
      <div>
        <p className="font-mono text-[12px] font-bold">{c.account_number || "—"}</p>
        <p className="text-[11px] text-outline truncate">{[c.account_name, c.bank_name].filter(Boolean).join(" · ") || "—"}</p>
      </div>
    ),
  },
  {
    key: "legacy_account_number",
    header: "Old account (9PSB wallet)",
    render: (c) =>
      c.legacy_account_number ? (
        <div className="flex items-center gap-2">
          <span className="font-mono text-[12px]">{c.legacy_account_number}</span>
          {c.legacy_wallet_suspended === true && <Tag tone="grey">Suspended</Tag>}
          {c.legacy_wallet_suspended === false && <Tag tone="amber">Not swept</Tag>}
        </div>
      ) : (
        <span className="text-[11px] text-outline">None (new account)</span>
      ),
  },
  {
    key: "how",
    header: "How",
    render: (c) => <span title={HOW_LABEL[c.how]?.text}><Tag tone={HOW_TONE[c.how] ?? "grey"}>{HOW_LABEL[c.how]?.label ?? c.how}</Tag></span>,
  },
  { key: "trigger", header: "Trigger", render: (c) => (c.trigger ? labelize(c.trigger) : <span className="text-outline">—</span>) },
  {
    key: "moved_amount",
    header: "Moved",
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (c) => (c.moved_amount === null ? <span className="text-outline">—</span> : formatMoney(c.moved_amount)),
    sortValue: (c) => Number(c.moved_amount ?? 0),
  },
  { key: "date_migrated", header: "Migrated", className: "whitespace-nowrap", render: (c) => formatDateTime(c.date_migrated), sortValue: (c) => c.date_migrated ?? "" },
  { key: "notified_at", header: "Notified", className: "whitespace-nowrap", render: (c) => (c.notified_at ? formatDateTime(c.notified_at) : <span className="text-outline">—</span>) },
];

export default function MigratedPage() {
  return (
    <Suspense fallback={<Loading />}>
      <MigratedList />
    </Suspense>
  );
}

function MigratedList() {
  const router = useRouter();
  const params = useSearchParams();
  const { filters, set, reset, page, setPage } = useFilters({
    how: params?.get("how") ?? "",
    search: params?.get("search") ?? "",
    from: params?.get("from") ?? "",
    to: params?.get("to") ?? "",
  });
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error } = useApi(() => orNull403(() => listMigratedCustomers(query)), `migrated:${JSON.stringify(query)}`);
  const summary = useApi(() => getMigrationSummary().catch(() => null), "migration-summary:migrated");
  const byHow = summary.data?.migrated_by_how;
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);

  const csv = async () => {
    setCsvBusy(true);
    setCsvError(null);
    try {
      await downloadMigratedCsv(filters);
    } catch (err) {
      setCsvError(errorMessage(err, "Download failed"));
    } finally {
      setCsvBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        crumbs={["Account migration", "Migrated"]}
        title="Migrated customers"
        description="Everyone on a virtual account, with their old 9PSB wallet number. Newest first."
        actions={
          <div className="flex items-center gap-2">
            {csvError && <span className="text-[11px] text-error max-w-60 truncate" title={csvError}>{csvError}</span>}
            <button className={btnSecondary} disabled={csvBusy} onClick={csv}>
              <Icon name="download" className="text-[16px]" /> {csvBusy ? "Preparing…" : "CSV"}
            </button>
          </div>
        }
      />

      {byHow && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {MIGRATED_HOW.map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => set("how", filters.how === h ? "" : h)}
              aria-pressed={filters.how === h}
              className={`text-left rounded-xl border p-4 transition-colors ${filters.how === h ? "border-primary bg-primary/5" : "border-outline-variant bg-white hover:border-secondary"}`}
            >
              <p className="text-[10px] uppercase font-bold tracking-wider text-outline">{HOW_LABEL[h].label}</p>
              <p className="text-headline-md font-bold tabular-nums text-primary">{formatCount(byHow[h] ?? 0)}</p>
              <p className="text-[11px] text-on-surface-variant">{HOW_LABEL[h].text}</p>
            </button>
          ))}
        </div>
      )}

      <FilterBar onReset={reset}>
        <Chips
          label="How"
          value={filters.how}
          onChange={(v) => set("how", v)}
          options={[{ value: "", label: "All" }, ...MIGRATED_HOW.map((h) => ({ value: h, label: HOW_LABEL[h].label, count: byHow ? byHow[h] ?? 0 : undefined }))]}
        />
        <SearchField label="Search" value={filters.search} onChange={(v) => set("search", v)} placeholder="Name, email, phone, account number (new or old)" />
        <DateRangeFields from={filters.from} to={filters.to} onChange={(k, v) => set(k, v)} />
      </FilterBar>

      {filters.how === "old_endpoint" && (
        <Alert tone="warning">These customers&apos; old wallets were never emptied or suspended. Open each one and use <b>Sweep old wallet</b>.</Alert>
      )}

      {data === null && !loading && !error ? (
        <Alert tone="info">This needs the <b>view account migration</b> permission.</Alert>
      ) : (
        <Panel
          title={data ? `${formatCount(data.count)} customer${data.count === 1 ? "" : "s"}` : "Customers"}
          actions={<span className="text-[11px] text-outline">Click a customer to open their migration</span>}
        >
          <DataTable
            columns={columns}
            rows={data?.data ?? []}
            rowKey={(c) => c.user_id}
            loading={loading}
            error={error}
            empty="No migrated customers match."
            onRowClick={(c) => router.push(customerHref(c.user_id))}
          />
          <Pager meta={data} onPage={setPage} />
        </Panel>
      )}
    </>
  );
}
