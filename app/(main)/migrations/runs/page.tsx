"use client";

import { useRouter } from "next/navigation";
import { Chips, orNull403 } from "@/components/hubs/parts";
import { NewRunPanel } from "@/components/migrations/NewRun";
import { OpenRunCard, RunStatusTag, SCOPE_LABEL, runHref, usePoll } from "@/components/migrations/parts";
import { Alert, DataTable, Loading, PageHeader, Pager, Panel, type Column } from "@/components/ui/kit";
import { formatCount, formatDateTime, formatMoney } from "@/lib/format";
import { getMigrationSummary, listMigrationRuns, type MigrationRun } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const columns: Column<MigrationRun>[] = [
  { key: "id", header: "Run", className: "font-bold text-primary", render: (r) => `#${r.id}` },
  { key: "status", header: "Status", render: (r) => <RunStatusTag status={r.status} /> },
  { key: "scope", header: "Who", render: (r) => SCOPE_LABEL[r.scope] ?? r.scope },
  {
    key: "progress",
    header: "Progress",
    render: (r) => (
      <div className="min-w-32">
        <div className="h-1.5 rounded-full bg-surface-container overflow-hidden">
          <div className="h-full bg-[#2e7d32]" style={{ width: `${Math.min(100, r.progress_percent ?? 0)}%` }} />
        </div>
        <p className="text-[11px] text-outline tabular-nums mt-0.5">{formatCount(r.processed)}/{formatCount(r.total)}</p>
      </div>
    ),
    sortValue: (r) => r.progress_percent,
  },
  { key: "completed", header: "Completed", align: "right", className: "tabular-nums", render: (r) => formatCount(r.completed), sortValue: (r) => r.completed },
  { key: "needs_review", header: "Review", align: "right", className: "tabular-nums", render: (r) => (r.needs_review ? <b className="text-[#B26A00]">{formatCount(r.needs_review)}</b> : "0"), sortValue: (r) => r.needs_review },
  { key: "failed", header: "Failed", align: "right", className: "tabular-nums", render: (r) => (r.failed ? <b className="text-error">{formatCount(r.failed)}</b> : "0"), sortValue: (r) => r.failed },
  { key: "moved_total", header: "Moved", align: "right", className: "tabular-nums whitespace-nowrap", render: (r) => formatMoney(r.moved_total) },
  { key: "created_by", header: "By", className: "text-[12px]", render: (r) => r.created_by },
  { key: "started_at", header: "Started", className: "whitespace-nowrap", render: (r) => formatDateTime(r.started_at), sortValue: (r) => r.started_at ?? "" },
];

export default function MigrationRunsPage() {
  const router = useRouter();
  const { filters, set, page, setPage } = useFilters({ status: "" });
  const query = { ...filters, page, page_size: 20 };
  const runs = useApi(() => orNull403(() => listMigrationRuns(query)), `migration-runs:${JSON.stringify(query)}`);
  const summary = useApi(() => getMigrationSummary().catch(() => null), "migration-summary:runs");
  const open = summary.data?.open_run ?? null;
  usePoll(summary.reload, !!open);
  usePoll(runs.reload, !!open);

  const disabledReason = summary.data && !summary.data.settings.enabled
    ? "Migrations are switched off. You can preview, but a run won't start until the master switch is on (Overview)."
    : open
      ? `Run #${open.id} is still ${open.status}. Finish or cancel it before starting another.`
      : null;

  return (
    <>
      <PageHeader crumbs={["Account migration", "Batch runs"]} title="Batch runs" description="Migrate many customers at a steady pace. Only one run can be open (running or paused) at a time." />

      {runs.data === null && !runs.loading && !runs.error ? (
        <Alert tone="info">This needs the <b>view account migration</b> permission.</Alert>
      ) : (
        <>
          {open && <OpenRunCard run={open} onChanged={() => { summary.reload(); runs.reload(); }} />}
          <div className="grid grid-cols-1 xl:grid-cols-5 gap-4 sm:gap-6 items-start">
            <div className="xl:col-span-3 space-y-4">
              <Chips
                label="Status"
                value={filters.status}
                onChange={(v) => set("status", v)}
                options={[{ value: "", label: "All" }, ...["running", "paused", "completed", "cancelled"].map((s) => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1) }))]}
              />
              <Panel title={runs.data ? `${formatCount(runs.data.count)} run${runs.data.count === 1 ? "" : "s"}` : "Runs"}>
                {runs.loading && !runs.data ? (
                  <Loading />
                ) : (
                  <DataTable columns={columns} rows={runs.data?.data ?? []} rowKey={(r) => r.id} error={runs.error} empty="No runs yet." onRowClick={(r) => router.push(runHref(r.id))} />
                )}
                <Pager meta={runs.data} onPage={setPage} />
              </Panel>
            </div>
            <div className="xl:col-span-2">
              <NewRunPanel disabledReason={disabledReason} onStarted={(run) => router.push(runHref(run.id))} />
            </div>
          </div>
        </>
      )}
    </>
  );
}
