"use client";

import { useParams, useRouter } from "next/navigation";
import { Chips } from "@/components/hubs/parts";
import { RunControls, RunProgress, RunStatusTag, SCOPE_LABEL, STATUS_LABEL, customerColumns, customerHref, runHref, usePoll } from "@/components/migrations/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, DetailGrid, Loading, PageHeader, Pager, Panel, StatCard, btnSecondary } from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney } from "@/lib/format";
import { MIGRATION_STATUSES, getMigrationRun, listMigrationRunCustomers } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

export default function MigrationRunPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const { data: run, setData, loading, error, reload } = useApi(() => getMigrationRun(id), `migration-run:${id}`);
  const open = run?.status === "running" || run?.status === "paused";
  // The contract asks for a poll every 10–30 s while a run is open.
  usePoll(reload, open, 15000);

  const { filters, set, page, setPage } = useFilters({ status: "" });
  const query = { ...filters, page, page_size: 25 };
  const customers = useApi(() => listMigrationRunCustomers(id, query), `migration-run-customers:${id}:${JSON.stringify(query)}`);
  usePoll(customers.reload, run?.status === "running", 30000);

  if (loading && !run) return <Loading label="Loading run..." />;
  if (error && !run) return <Alert tone="error">{error}</Alert>;
  if (!run) return null;

  return (
    <>
      <PageHeader
        crumbs={["Account migration", "Batch runs", `#${run.id}`]}
        title={<span className="flex flex-wrap items-center gap-2">Run #{run.id} <RunStatusTag status={run.status} /></span>}
        description={`${SCOPE_LABEL[run.scope] ?? run.scope} · ${formatCount(run.per_minute)} per minute · started by ${run.created_by}`}
        actions={
          <>
            <RunControls run={run} onChanged={(r) => { setData(r); customers.reload(); }} onRetried={(r) => router.push(runHref(r.id))} />
            <button className={btnSecondary} onClick={() => router.push("/migrations/runs")}><Icon name="arrow_back" className="text-[16px]" /> Runs</button>
          </>
        }
      />

      {run.status === "paused" && (
        <Alert tone="warning"><b>Paused</b>{run.pause_reason ? `: ${run.pause_reason}` : ""}. Look at the failed customers below before resuming.</Alert>
      )}

      <Panel title="Progress" actions={open ? <span className="text-[11px] text-outline">Updates every 15 seconds · last tick {formatDateTime(run.last_tick_at)}</span> : undefined}>
        <div className="p-4"><RunProgress run={run} /></div>
      </Panel>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Completed" value={formatCount(run.completed)} tone="good" />
        <StatCard label="Needs review" value={formatCount(run.needs_review)} tone={run.needs_review ? "warn" : undefined} />
        <StatCard label="Failed" value={formatCount(run.failed)} tone={run.failed ? "bad" : undefined} />
        <StatCard label="Moved to operational" value={formatMoney(run.moved_total)} sub={`${formatCount(run.skipped)} skipped`} />
      </div>

      <Panel title="Run">
        <DetailGrid
          items={[
            { label: "Customers", value: formatCount(run.total) },
            { label: "Started", value: formatDateTime(run.started_at) },
            { label: "Finished", value: run.finished_at ? formatDateTime(run.finished_at) : "—" },
            { label: "Started by", value: run.created_by },
          ]}
        />
      </Panel>

      <Chips
        label="Customer status"
        value={filters.status}
        onChange={(v) => set("status", v)}
        options={[{ value: "", label: "All" }, ...MIGRATION_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))]}
      />
      <Panel title={customers.data ? `${formatCount(customers.data.count)} customer${customers.data.count === 1 ? "" : "s"}` : "Customers"}>
        <DataTable
          columns={customerColumns}
          rows={customers.data?.data ?? []}
          rowKey={(c) => c.user_id}
          loading={customers.loading && !customers.data}
          error={customers.error}
          empty="No customers match."
          onRowClick={(c) => router.push(customerHref(c.user_id))}
        />
        <Pager meta={customers.data} onPage={setPage} />
      </Panel>
    </>
  );
}
