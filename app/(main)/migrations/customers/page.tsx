"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Chips, orNull403 } from "@/components/hubs/parts";
import { APP_LABEL, STATE_LABEL, customerColumns, customerHref } from "@/components/migrations/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, FilterBar, Loading, PageHeader, Pager, Panel, SearchField, SelectField, btnSecondary } from "@/components/ui/kit";
import { errorMessage, formatCount } from "@/lib/format";
import { MIGRATION_APPS, downloadMigrationCustomersCsv, listMigrationCustomers } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const STATE_CHIPS = ["", "not_migrated", "migrated", "migrated_unverified", "needs_review", "failed", "in_progress", "pending", "rolled_back"];

export default function MigrationCustomersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <CustomersList />
    </Suspense>
  );
}

function CustomersList() {
  const router = useRouter();
  const params = useSearchParams();
  const { filters, set, reset, page, setPage } = useFilters({
    state: params?.get("state") ?? "",
    app: params?.get("app") ?? "",
    search: params?.get("search") ?? "",
    run: params?.get("run") ?? "",
  });
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error } = useApi(() => orNull403(() => listMigrationCustomers(query)), `migration-customers:${JSON.stringify(query)}`);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);

  const csv = async () => {
    setCsvBusy(true);
    setCsvError(null);
    try {
      await downloadMigrationCustomersCsv(filters);
    } catch (err) {
      setCsvError(errorMessage(err, "Download failed"));
    } finally {
      setCsvBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        crumbs={["Account migration", "Customers"]}
        title="Customers"
        description="Find a customer to dry-run, migrate step by step, resolve, sweep or roll back."
        actions={
          <div className="flex items-center gap-2">
            {csvError && <span className="text-[11px] text-error max-w-60 truncate" title={csvError}>{csvError}</span>}
            <button className={btnSecondary} disabled={csvBusy} onClick={csv}>
              <Icon name="download" className="text-[16px]" /> {csvBusy ? "Preparing…" : "CSV"}
            </button>
          </div>
        }
      />
      <FilterBar onReset={reset}>
        <Chips label="State" value={filters.state} onChange={(v) => set("state", v)} options={STATE_CHIPS.map((v) => ({ value: v, label: v ? STATE_LABEL[v] : "All" }))} />
        <SelectField label="App" value={filters.app} onChange={(v) => set("app", v)} options={MIGRATION_APPS.map((a) => ({ value: a, label: APP_LABEL[a] }))} className="w-44" />
        <SearchField label="Search" value={filters.search} onChange={(v) => set("search", v)} placeholder="Name, email, phone, account number (new or old)" />
        {filters.run && (
          <button type="button" onClick={() => set("run", "")} className="self-end mb-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary text-on-primary text-[12px] font-bold">
            Run #{filters.run} <Icon name="close" className="text-[14px]" />
          </button>
        )}
      </FilterBar>

      {data === null && !loading && !error ? (
        <Alert tone="info">This needs the <b>view account migration</b> permission.</Alert>
      ) : (
        <Panel
          title={data ? `${formatCount(data.count)} customer${data.count === 1 ? "" : "s"}` : "Customers"}
          actions={<span className="text-[11px] text-outline">Click a customer to open their migration</span>}
        >
          <DataTable
            columns={customerColumns}
            rows={data?.data ?? []}
            rowKey={(c) => c.user_id}
            loading={loading}
            error={error}
            empty="No customers match."
            onRowClick={(c) => router.push(customerHref(c.user_id))}
          />
          <Pager meta={data} onPage={setPage} />
        </Panel>
      )}
    </>
  );
}
