"use client";

/** Shared pieces for the account migration pages (account_migration_api_contract.md). */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Alert, Modal, Tag, btnDanger, btnPrimary, btnSecondary, inputCls, type Column } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage, formatCount, formatDateTime, formatMoney } from "@/lib/format";
import {
  MIGRATION_STEPS, migrationRunAction, type Migration, type MigrationApp, type MigrationCustomer, type MigrationRun,
  type MigrationStatus, type MigrationStep, type RunScope,
} from "@/lib/staffApi";

export const STATUS_LABEL: Record<MigrationStatus, string> = {
  pending: "Pending",
  in_progress: "In progress",
  completed: "Completed",
  needs_review: "Needs review",
  failed: "Failed",
  rolled_back: "Rolled back",
};

export const STATE_LABEL: Record<string, string> = {
  not_migrated: "Not migrated",
  migrated: "Migrated",
  migrated_unverified: "Migrated, not verified",
  ...STATUS_LABEL,
};

export const APP_LABEL: Record<MigrationApp, string> = { v2: "New app (v2)", v1: "Old app only (v1)", dormant: "Dormant" };
export const APP_SHORT: Record<MigrationApp, string> = { v2: "v2", v1: "v1", dormant: "Dormant" };

export const HOW_LABEL: Record<string, { label: string; text: string }> = {
  migration: { label: "Migrated", text: "Moved by this flow: wallet emptied and suspended." },
  old_endpoint: { label: "Old endpoint", text: "Moved by the old in-app endpoint. The old wallet hasn't been swept." },
  new_account: { label: "New account", text: "Only ever had a virtual account (KYC approved on the new app). Nothing to move." },
};

export const SCOPE_LABEL: Record<RunScope, string> = {
  v2_active: "Active on the new app (v2)",
  v1_only: "Old app only (v1)",
  dormant: "Dormant",
  all: "Everyone not migrated",
  user_ids: "Specific customers",
};

export const STEP_LABEL: Record<MigrationStep, string> = {
  preflight: "Pre-flight checks",
  lock: "Pause outbound transfers",
  snapshot: "Snapshot balances",
  balance_check: "Wallet matches ledger",
  virtual_account: "Create virtual account",
  move_funds: "Move funds to operational",
  suspend_wallet: "Suspend old wallet",
  verify_empty: "Verify wallet is empty",
  finalize: "Switch account & unlock",
  notify: "Email & push sent",
};

const STATUS_TONE: Record<MigrationStatus, "grey" | "amber" | "green" | "red" | "blue"> = {
  pending: "grey",
  in_progress: "blue",
  completed: "green",
  needs_review: "amber",
  failed: "red",
  rolled_back: "grey",
};

export const STATUS_COLOR: Record<MigrationStatus, string> = {
  pending: "#94a3b8",
  in_progress: "#0284c7",
  completed: "#2e7d32",
  needs_review: "#c08a00",
  failed: "#c62828",
  rolled_back: "#64748b",
};

export function MigrationStatusTag({ migration, migrated }: { migration: Migration | null; migrated?: boolean }) {
  if (!migration) {
    return migrated ? <Tag tone="amber">Migrated, not verified</Tag> : <Tag tone="grey">Not started</Tag>;
  }
  return <Tag tone={STATUS_TONE[migration.status]}>{STATUS_LABEL[migration.status] ?? migration.status}</Tag>;
}

export const customerHref = (userId: number | string) => `/migrations/customers/${userId}`;
export const runHref = (id: number | string) => `/migrations/runs/${id}`;

/** A customer counts as "migrated, unverified" when the old in-app endpoint moved them but nobody emptied the wallet. */
export const needsSweep = (c: Pick<MigrationCustomer, "migrated" | "migration">) => c.migrated && (!c.migration || (c.migration.status === "completed" && !c.migration.wallet_suspended));

export const customerColumns: Column<MigrationCustomer>[] = [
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
  { key: "app", header: "App", render: (c) => <Tag tone={c.app === "v2" ? "blue" : c.app === "v1" ? "amber" : "grey"}>{APP_SHORT[c.app] ?? c.app}</Tag> },
  {
    key: "account_number",
    header: "Account number",
    render: (c) => (
      <div>
        <p className="font-mono text-[12px]">{c.account_number || "—"}</p>
        <p className="text-[11px] text-outline">
          {c.account_type || "—"}
          {(() => {
            const old = c.legacy_account_number ?? c.migration?.legacy_account_number;
            return old && old !== c.account_number ? ` · was ${old}` : "";
          })()}
        </p>
      </div>
    ),
  },
  { key: "status", header: "Migration", render: (c) => <MigrationStatusTag migration={c.migration} migrated={c.migrated} /> },
  { key: "step", header: "Last step", render: (c) => (c.migration?.step ? <span className="text-[12px]">{STEP_LABEL[c.migration.step as MigrationStep] ?? c.migration.step}</span> : <span className="text-outline">—</span>) },
  {
    key: "wallet_status",
    header: "Old wallet",
    render: (c) => (
      <div className="flex flex-wrap gap-1">
        {c.wallet_status ? <Tag tone={c.wallet_status.toUpperCase() === "SUSPENDED" ? "grey" : "green"}>{c.wallet_status}</Tag> : <span className="text-outline">—</span>}
        {c.outbound_locked && <Tag tone="red">Locked</Tag>}
      </div>
    ),
  },
  {
    key: "moved_amount",
    header: "Moved",
    align: "right",
    className: "tabular-nums whitespace-nowrap",
    render: (c) => (c.migration?.moved_amount ? formatMoney(c.migration.moved_amount) : <span className="text-outline">—</span>),
    sortValue: (c) => Number(c.migration?.moved_amount ?? 0),
  },
  {
    key: "updated",
    header: "Updated",
    className: "whitespace-nowrap",
    render: (c) => (c.migration?.updated_at ? formatDateTime(c.migration.updated_at) : c.date_migrated ? formatDateTime(c.date_migrated) : <span className="text-outline">—</span>),
  },
];

/**
 * The ten steps as a vertical tracker. Steps up to `migration.step` are done; the next one is where it
 * stopped (failed, needs review) or is running.
 */
export function StepTracker({ migration }: { migration: Migration | null }) {
  const last = migration?.step ? MIGRATION_STEPS.indexOf(migration.step as MigrationStep) : -1;
  const status = migration?.status;
  return (
    <ol className="p-4 space-y-0">
      {MIGRATION_STEPS.map((step, i) => {
        const done = i <= last && status !== "rolled_back";
        const current = i === last + 1 && !!status && status !== "completed" && status !== "pending";
        const tone = done
          ? "bg-[#2E7D32] text-white"
          : current && (status === "failed" || status === "needs_review")
            ? status === "failed" ? "bg-[#C62828] text-white" : "bg-[#c08a00] text-white"
            : current
              ? "bg-[#0284c7] text-white"
              : "bg-surface-container text-outline";
        const icon = done ? "check" : current && status === "failed" ? "close" : current && status === "needs_review" ? "priority_high" : current ? "more_horiz" : null;
        return (
          <li key={step} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${tone}`}>
                {icon ? <Icon name={icon} className="text-[14px]" /> : i + 1}
              </span>
              {i < MIGRATION_STEPS.length - 1 && <span className={`w-0.5 flex-1 min-h-4 ${done ? "bg-[#2E7D32]" : "bg-outline-variant"}`} />}
            </div>
            <div className="pb-3 min-w-0">
              <p className={`text-body-sm ${done || current ? "font-bold text-primary" : "text-on-surface-variant"}`}>{STEP_LABEL[step]}</p>
              <p className="text-[11px] text-outline font-mono">{step}</p>
              {current && status === "failed" && migration?.last_error && <p className="text-[12px] text-error mt-0.5">{migration.last_error}</p>}
              {current && status === "needs_review" && <p className="text-[12px] text-[#7a5900] mt-0.5">Stopped here for review{migration?.last_error ? `: ${migration.last_error}` : "."}</p>}
              {current && status === "in_progress" && <p className="text-[12px] text-[#0284c7] mt-0.5">Next step. Stopped on purpose, or still running.</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Re-run `reload` every `ms` while `active`, so a running batch's progress stays fresh. */
export function usePoll(reload: () => void, active: boolean, ms = 15000) {
  useEffect(() => {
    if (!active) return;
    const t = setInterval(reload, ms);
    return () => clearInterval(t);
  }, [reload, active, ms]);
}

const RUN_TONE: Record<string, "green" | "amber" | "grey" | "blue"> = { running: "blue", paused: "amber", completed: "green", cancelled: "grey" };
export function RunStatusTag({ status }: { status: string }) {
  return <Tag tone={RUN_TONE[status] ?? "grey"}>{status}</Tag>;
}

/** A run's progress: one bar split by outcome, plus the counts. */
export function RunProgress({ run }: { run: MigrationRun }) {
  const total = Math.max(1, run.total);
  const parts = [
    { key: "completed", label: "Completed", value: run.completed, color: "#2e7d32" },
    { key: "needs_review", label: "Needs review", value: run.needs_review, color: "#c08a00" },
    { key: "failed", label: "Failed", value: run.failed, color: "#c62828" },
    { key: "skipped", label: "Skipped", value: run.skipped, color: "#94a3b8" },
  ];
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-[12px]">
        <span className="font-bold text-primary tabular-nums">
          {formatCount(run.processed)} of {formatCount(run.total)} processed ({(run.progress_percent ?? 0).toFixed(1)}%)
        </span>
        <span className="text-on-surface-variant tabular-nums">{formatCount(run.remaining)} left{run.status === "running" && run.per_minute ? ` · ~${formatCount(Math.ceil(run.remaining / run.per_minute))} min` : ""}</span>
      </div>
      <div className="flex h-3 rounded-full overflow-hidden bg-surface-container">
        {parts.map((p) => (p.value > 0 ? <span key={p.key} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} title={`${p.label}: ${formatCount(p.value)}`} /> : null))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
        {parts.map((p) => (
          <span key={p.key} className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: p.color }} />
            <span className="text-on-surface-variant">{p.label}</span>
            <b className="tabular-nums">{formatCount(p.value)}</b>
          </span>
        ))}
        <span className="text-on-surface-variant">Moved <b className="tabular-nums text-primary">{formatMoney(run.moved_total)}</b></span>
      </div>
    </div>
  );
}

/** Pause / resume / cancel / retry failed, with a confirmation for cancel and retry. */
export function RunControls({ run, onChanged, onRetried }: { run: MigrationRun; onChanged: (r: MigrationRun) => void; onRetried?: (r: MigrationRun) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"cancel" | "retry-failed" | null>(null);
  const act = async (action: "pause" | "resume" | "cancel" | "retry-failed") => {
    setBusy(action);
    setError(null);
    try {
      const res = await migrationRunAction(run.id, action);
      setConfirm(null);
      if (action === "retry-failed") onRetried?.(res.data);
      else onChanged(res.data);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? `${errorMessage(err)} (the run may have changed; refresh)` : errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const open = run.status === "running" || run.status === "paused";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {error && <span className="text-[12px] text-error">{error}</span>}
      {run.status === "running" && (
        <button className={btnSecondary} disabled={!!busy} onClick={() => act("pause")}>
          <Icon name="pause" className="text-[16px]" /> {busy === "pause" ? "Pausing…" : "Pause"}
        </button>
      )}
      {run.status === "paused" && (
        <button className={btnPrimary} disabled={!!busy} onClick={() => act("resume")}>
          <Icon name="play_arrow" className="text-[16px]" /> {busy === "resume" ? "Resuming…" : "Resume"}
        </button>
      )}
      {open && (
        <button className={btnDanger} disabled={!!busy} onClick={() => setConfirm("cancel")}>
          <Icon name="stop" className="text-[16px]" /> Cancel run
        </button>
      )}
      {!open && run.failed > 0 && (
        <button className={btnSecondary} disabled={!!busy} onClick={() => setConfirm("retry-failed")}>
          <Icon name="replay" className="text-[16px]" /> Retry {formatCount(run.failed)} failed
        </button>
      )}
      {confirm && (
        <Modal
          title={confirm === "cancel" ? `Cancel run #${run.id}?` : `Retry run #${run.id}'s failed customers?`}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button className={btnSecondary} onClick={() => setConfirm(null)}>Back</button>
              <button className={confirm === "cancel" ? btnDanger : btnPrimary} disabled={!!busy} onClick={() => act(confirm)}>
                {busy ? "Working…" : confirm === "cancel" ? "Cancel run" : "Start retry run"}
              </button>
            </>
          }
        >
          {confirm === "cancel" ? (
            <p className="text-body-sm">
              {formatCount(run.remaining)} customers not yet processed will be left as they are. Customers already migrated stay migrated. A cancelled run can&apos;t be resumed.
            </p>
          ) : (
            <p className="text-body-sm">
              Starts a new run with the {formatCount(run.failed)} customers from this run whose migration failed. Each retry continues from the step that failed. Only one run can be open at a time.
            </p>
          )}
          {error && <Alert tone="error">{error}</Alert>}
        </Modal>
      )}
    </div>
  );
}

/** Compact card for the open run, for the overview. */
export function OpenRunCard({ run, onChanged }: { run: MigrationRun; onChanged: (r: MigrationRun) => void }) {
  return (
    <div className={`rounded-xl border p-4 space-y-3 ${run.status === "paused" ? "border-[#f0bf56] bg-[#FFF8E1]" : "border-[#90caf9] bg-[#E3F2FD]"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Icon name={run.status === "paused" ? "pause_circle" : "autorenew"} className={`text-[22px] ${run.status === "running" ? "animate-spin [animation-duration:3s]" : ""}`} />
        <Link href={runHref(run.id)} className="font-bold text-primary hover:underline">Run #{run.id}</Link>
        <RunStatusTag status={run.status} />
        <span className="text-[12px] text-on-surface-variant">{SCOPE_LABEL[run.scope] ?? run.scope} · {formatCount(run.per_minute)}/min · by {run.created_by}</span>
        <div className="ml-auto"><RunControls run={run} onChanged={onChanged} /></div>
      </div>
      {run.pause_reason && <p className="text-[12px] text-[#7a5900]"><b>Paused:</b> {run.pause_reason}</p>}
      <RunProgress run={run} />
    </div>
  );
}

/** `errors.migration` from a 422, when the backend sent one. */
export function migrationFromError(err: unknown): Migration | null {
  if (!(err instanceof ApiError)) return null;
  const errors = err.body?.errors;
  if (errors && typeof errors === "object" && "migration" in errors) return (errors as { migration: Migration }).migration ?? null;
  return null;
}

/** A text box the user must fill with an exact phrase before a dangerous button unlocks. */
export function ConfirmPhrase({ phrase, value, onChange, label }: { phrase: string; value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-[12px] text-on-surface-variant">
        {label ?? "To confirm, type"} <b className="font-mono text-primary select-all">{phrase}</b>
      </span>
      <input className={`${inputCls} font-mono`} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} />
    </label>
  );
}
