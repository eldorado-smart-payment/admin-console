"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { BalanceStatusTag, BalanceSummary, ProviderStatusTags } from "@/components/config/providers";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, DetailGrid, Loading, PageHeader, Panel, StatCard, btnSecondary } from "@/components/ui/kit";
import { displayValue } from "@/lib/config";
import { formatCount, formatDateTime, formatMoney } from "@/lib/format";
import { getProvider } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

export default function ProviderPage() {
  const key = useParams<{ key: string }>()?.key ?? "";
  const [refreshTick, setRefreshTick] = useState(0);
  const { data: p, loading, error } = useApi(() => getProvider(key, refreshTick > 0), `provider:${key}:${refreshTick}`);

  if (!p && error) return <Alert tone="error">{error}</Alert>;
  if (!p) return <Loading label="Loading provider..." />;

  return (
    <>
      <PageHeader
        crumbs={["Terminal", "Providers", p.name]}
        title={p.name}
        description={p.category}
        actions={
          <>
            <Link href="/providers" className={btnSecondary}>
              <Icon name="arrow_back" className="text-[16px]" /> All providers
            </Link>
            {p.in_use && (
              <button className={btnSecondary} disabled={loading} onClick={() => setRefreshTick((t) => t + 1)}>
                <Icon name="refresh" className="text-[16px]" /> {loading ? "Checking…" : "Refresh balance"}
              </button>
            )}
            {p.dashboard_url && (
              <a href={p.dashboard_url} target="_blank" rel="noopener noreferrer" className={btnSecondary}>
                <Icon name="open_in_new" className="text-[16px]" /> Provider dashboard
              </a>
            )}
          </>
        }
      />
      {error && <Alert tone="error">{error}</Alert>}
      {p.alerts.map((a, i) => (
        <Alert key={i} tone={a.level === "error" ? "error" : "warning"}>{a.message}</Alert>
      ))}

      <div className={`grid grid-cols-1 lg:grid-cols-3 gap-4 ${loading ? "opacity-60" : ""}`}>
        <Panel title="Status" className="lg:col-span-2">
          <div className="p-4 space-y-3">
            <ProviderStatusTags p={p} />
            <div>
              <p className="text-[10px] font-bold text-outline uppercase mb-1">Used for</p>
              <ul className="text-body-sm list-disc pl-5 space-y-0.5">
                {p.used_for.map((u) => <li key={u}>{u}</li>)}
              </ul>
            </div>
          </div>
          {p.messaging && (
            <DetailGrid
              items={[
                { label: "Place in failover order", value: p.messaging.position_in_failover ?? "Not in the order" },
                { label: "Cooldown", value: p.messaging.in_cooldown ? "Recently failed; being skipped" : "No" },
              ]}
            />
          )}
        </Panel>
        <Panel title={<span className="flex items-center gap-2">Balance <BalanceStatusTag balance={p.balance} /></span>}>
          <div className="p-4">
            <BalanceSummary balance={p.balance} />
          </div>
        </Panel>
      </div>

      {p.activity && (
        <Panel title={`Activity, last ${p.activity.period_days ?? 30} days`}>
          <div className="p-4 grid grid-cols-2 lg:grid-cols-5 gap-3">
            <StatCard label="Completed" value={formatCount(p.activity.count)} />
            <StatCard label="Volume" value={formatMoney(p.activity.volume)} />
            <StatCard label="Failed or reversed" value={formatCount(p.activity.failed)} tone={p.activity.failed > 0 ? "warn" : undefined} />
            <StatCard label="Pending" value={formatCount(p.activity.pending)} />
            <StatCard label="Last transaction" value={<span className="text-body-sm">{formatDateTime(p.activity.last_transaction_at)}</span>} />
          </div>
        </Panel>
      )}

      <Panel
        title="Settings"
        actions={<Link href="/config" className="text-secondary font-bold text-label-md hover:underline">Edit in Configuration</Link>}
      >
        <DataTable
          columns={[
            { key: "key", header: "Setting", render: (s) => <span className="font-mono text-[12px] font-bold text-primary break-all">{s.key}</span> },
            { key: "value", header: "Value", render: (s) => <span className="break-all">{displayValue(s.value)}</span> },
          ]}
          rows={p.settings}
          rowKey={(s) => s.key}
          empty="No settings for this provider are editable here. Its credentials stay in the server environment."
        />
      </Panel>
    </>
  );
}
