"use client";

import Link from "next/link";
import { useState } from "react";
import { BalanceStatusTag, BalanceSummary, ProviderStatusTags } from "@/components/config/providers";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, BOOL_OPTIONS, FilterBar, Loading, PageHeader, SelectField, btnSecondary,
} from "@/components/ui/kit";
import { listProviders, type ProviderInfo } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

function ProviderCard({ p }: { p: ProviderInfo }) {
  return (
    <Link
      href={`/providers/${p.key}`}
      className="group bg-white rounded-xl border border-outline-variant shadow-sm p-4 flex flex-col gap-3 hover:border-secondary transition-colors min-w-0"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-body-lg font-bold text-primary group-hover:underline">{p.name}</h3>
          <p className="text-[11px] text-outline font-mono">{p.key}</p>
        </div>
        <BalanceStatusTag balance={p.balance} />
      </div>
      <ProviderStatusTags p={p} />
      <ul className="text-[12px] text-on-surface-variant list-disc pl-4 space-y-0.5">
        {p.used_for.map((u) => <li key={u}>{u}</li>)}
      </ul>
      <div className="mt-auto pt-3 border-t border-outline-variant">
        <BalanceSummary balance={p.balance} />
      </div>
    </Link>
  );
}

export default function ProvidersPage() {
  const { filters, set, reset } = useFilters({ category: "", in_use: "" });
  const [refreshTick, setRefreshTick] = useState(0);
  // A refresh is a fresh request with refresh=true; the tick makes the key unique.
  const { data, loading, error } = useApi(
    () => listProviders({ ...filters, refresh: refreshTick > 0 }),
    `providers:${JSON.stringify(filters)}:${refreshTick}`,
  );

  const grouped = (data?.categories ?? [])
    .map((c) => ({ category: c, items: (data?.providers ?? []).filter((p) => p.category === c) }))
    .filter((g) => g.items.length > 0);

  return (
    <>
      <PageHeader
        crumbs={["Terminal", "Providers"]}
        title="Providers"
        description="Every third-party service the app uses: what it's for, whether it's configured, and our live balance where the provider offers one."
        actions={
          <button
            className={btnSecondary}
            disabled={loading}
            onClick={() => setRefreshTick((t) => t + 1)}
          >
            <Icon name="refresh" className="text-[16px]" /> {loading && refreshTick > 0 ? "Checking…" : "Refresh balances"}
          </button>
        }
      />
      <Alert tone="info">
        Balances are cached for 5 minutes; a refresh reuses any balance under a minute old. Keys and secrets are never shown,
        only whether they are set, and bank account numbers are masked.
      </Alert>

      {data && data.alerts.length > 0 && (
        <div className="space-y-2">
          {data.alerts.map((a, i) => (
            <Alert key={`${a.provider}:${i}`} tone={a.level === "error" ? "error" : "warning"}>
              <Link href={`/providers/${a.provider}`} className="font-bold underline">
                {data.providers.find((p) => p.key === a.provider)?.name ?? a.provider}
              </Link>
              : {a.message}
            </Alert>
          ))}
        </div>
      )}

      <FilterBar onReset={reset}>
        <SelectField
          label="Category"
          value={filters.category}
          onChange={(v) => set("category", v)}
          options={(data?.categories ?? []).map((c) => ({ value: c, label: c }))}
          className="w-48"
        />
        <SelectField label="In use" value={filters.in_use} onChange={(v) => set("in_use", v)} options={BOOL_OPTIONS} className="w-32" />
      </FilterBar>

      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : !data ? (
        <Loading label="Checking providers..." />
      ) : grouped.length === 0 ? (
        <p className="p-6 text-center text-body-sm text-on-surface-variant">No providers match these filters.</p>
      ) : (
        <div className={`space-y-6 ${loading ? "opacity-60" : ""}`}>
          {grouped.map((g) => (
            <section key={g.category} className="space-y-3">
              <h3 className="text-body-lg font-bold text-primary">
                {g.category} <span className="text-outline font-normal">({g.items.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
                {g.items.map((p) => <ProviderCard key={p.key} p={p} />)}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
