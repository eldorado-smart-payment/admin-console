"use client";

/**
 * What staff can do to one customer's migration: dry run, migrate (fully or step by step),
 * retry / mark completed / release, sweep an unverified migration, and roll back (superusers).
 */
import { useState, type ReactNode } from "react";
import { ConfirmPhrase, STEP_LABEL, migrationFromError, needsSweep } from "@/components/migrations/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, DetailGrid, Modal, Panel, Tag, btnDanger, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage, formatMoney } from "@/lib/format";
import {
  MIGRATION_STEPS, dryRunMigration, resolveMigration, rollbackMigration, runMigration, sweepMigration,
  type DryRun, type Migration, type MigrationCustomerDetail, type MigrationStep, type ResolveAction,
} from "@/lib/staffApi";

export type Outcome = { tone: "success" | "error" | "warning"; text: string };

type Props = {
  customer: MigrationCustomerDetail;
  /** The customer after an action (200), or just their migration after a stop (422). */
  onUpdated: (next: { customer?: MigrationCustomerDetail; migration?: Migration | null }) => void;
  onOutcome: (o: Outcome) => void;
};

type Dialog = "dry" | "migrate" | "retry" | "mark_completed" | "release" | "sweep" | "rollback" | null;

export function MigrationActions({ customer, onUpdated, onOutcome }: Props) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const m = customer.migration;
  const status = m?.status ?? null;

  const canMigrate = !customer.migrated && (status === null || status === "pending" || status === "in_progress");
  const canRetry = status === "failed" || status === "needs_review" || status === "rolled_back";
  const canMarkCompleted = status === "needs_review" || status === "failed";
  // Release only while the account number hasn't changed yet.
  const canRelease = (status === "in_progress" || status === "needs_review" || status === "failed") && !customer.migrated;
  // Nothing to sweep for customers who only ever had a virtual account.
  const canSweep = needsSweep(customer) && customer.legacy_account_number !== null;
  const canRollback = status === "completed";

  const close = () => setDialog(null);
  const done = (o: Outcome, next: Parameters<Props["onUpdated"]>[0]) => {
    onUpdated(next);
    onOutcome(o);
    close();
  };
  /** A 422 means the migration stopped: show why and refresh the migration it sent back. */
  const failed = (err: unknown) => {
    const migration = migrationFromError(err);
    if (migration) onUpdated({ migration });
    const stopped = err instanceof ApiError && err.status === 422;
    const busy = err instanceof ApiError && err.status === 409;
    onOutcome({
      tone: stopped || busy ? "warning" : "error",
      text: busy ? `${errorMessage(err)} Wait a moment, then refresh.` : stopped ? `Stopped: ${errorMessage(err)}` : errorMessage(err),
    });
    close();
  };

  return (
    <Panel title="Actions">
      <div className="p-4 space-y-2">
        <ActionRow icon="science" title="Dry run" text="Checks everything and the live wallet balance. Changes nothing." onClick={() => setDialog("dry")} enabled={!customer.migrated} />
        <ActionRow
          icon="swap_horiz"
          title={status === "in_progress" ? "Continue migration" : "Migrate"}
          text={status === "in_progress" ? `Stopped after “${m?.step ? STEP_LABEL[m.step as MigrationStep] : "—"}”. Continue to the next step or finish.` : "Run the whole migration, or stop after a step to check the 9PSB portal."}
          onClick={() => setDialog("migrate")}
          enabled={canMigrate}
          primary
        />
        <ActionRow icon="replay" title="Retry" text={status === "rolled_back" ? "Restart the rolled-back migration." : "Continue from where it stopped."} onClick={() => setDialog("retry")} enabled={canRetry} />
        <ActionRow icon="task_alt" title="Mark completed" text="You've checked on 9PSB that the old wallet is empty. Finishes without calling 9PSB." onClick={() => setDialog("mark_completed")} enabled={canMarkCompleted} />
        <ActionRow icon="lock_open" title="Release" text="Unlock the customer and put the migration back to pending. Only before the account number changes." onClick={() => setDialog("release")} enabled={canRelease} />
        <ActionRow icon="cleaning_services" title="Sweep old wallet" text="For customers moved by the old in-app endpoint: empty and suspend the old wallet." onClick={() => setDialog("sweep")} enabled={canSweep} />
        <div className="pt-3 mt-1 border-t border-dashed border-error/40">
          <p className="text-[10px] uppercase font-bold tracking-wider text-error mb-2">Superusers only</p>
          <ActionRow icon="undo" title="Roll back" text="Return the money to the wallet, turn it back on and restore the old number. Refused if the customer has transacted since." onClick={() => setDialog("rollback")} enabled={canRollback} danger />
        </div>
      </div>

      {dialog === "dry" && <DryRunDialog customer={customer} onClose={close} />}
      {dialog === "migrate" && (
        <MigrateDialog
          customer={customer}
          onClose={close}
          onDone={(res, stopAfter) =>
            done(
              { tone: "success", text: res.message || (stopAfter ? `Stopped after “${STEP_LABEL[stopAfter]}” as asked.` : "Migration completed.") },
              { customer: res.data },
            )
          }
          onError={failed}
        />
      )}
      {(dialog === "retry" || dialog === "mark_completed" || dialog === "release") && (
        <ResolveDialog
          action={dialog}
          onClose={close}
          run={(note) => resolveMigration(customer.user_id, dialog, note)}
          onDone={(res) => done({ tone: "success", text: res.message || "Done." }, { customer: res.data })}
          onError={failed}
        />
      )}
      {dialog === "sweep" && (
        <SimpleConfirm
          title="Sweep the old wallet?"
          body={<>Moves whatever is in old wallet <b className="font-mono">{m?.legacy_account_number || customer.legacy_account_number || "—"}</b> to the operational account and suspends it. The customer&apos;s balance in the app doesn&apos;t change.</>}
          confirmLabel="Sweep"
          onClose={close}
          run={() => sweepMigration(customer.user_id)}
          onDone={(res) => {
            const moved = res.data.moved_amount ?? res.data.amount;
            done({ tone: "success", text: res.message || `Swept${moved ? ` ${formatMoney(moved)}` : ""}. The old wallet is suspended.` }, { migration: res.data.migration });
          }}
          onError={failed}
        />
      )}
      {dialog === "rollback" && <RollbackDialog customer={customer} onClose={close} onDone={(res) => done({ tone: "success", text: res.message || "Rolled back." }, { customer: res.data })} onError={failed} />}
    </Panel>
  );
}

function ActionRow({ icon, title, text, onClick, enabled, primary, danger }: {
  icon: string;
  title: string;
  text: string;
  onClick: () => void;
  enabled: boolean;
  primary?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={!enabled}
      onClick={onClick}
      className={`w-full text-left flex gap-3 p-2.5 rounded-lg border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
        danger ? "border-error/40 hover:enabled:bg-error-container" : primary && enabled ? "border-primary bg-primary/5 hover:bg-primary/10" : "border-outline-variant hover:enabled:border-secondary"
      }`}
    >
      <Icon name={icon} className={`text-[20px] mt-0.5 ${danger ? "text-error" : "text-secondary"}`} />
      <span className="min-w-0">
        <span className={`block text-body-sm font-bold ${danger ? "text-error" : "text-primary"}`}>{title}</span>
        <span className="block text-[11px] text-on-surface-variant">{text}</span>
      </span>
    </button>
  );
}

function DryRunDialog({ customer, onClose }: { customer: MigrationCustomerDetail; onClose: () => void }) {
  const [result, setResult] = useState<DryRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await dryRunMigration(customer.user_id));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const yes = (v: boolean) => <Tag tone={v ? "green" : "grey"}>{v ? "Yes" : "No"}</Tag>;
  return (
    <Modal
      title="Dry run"
      onClose={onClose}
      wide
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Close</button>
          <button className={btnPrimary} disabled={busy} onClick={run}>
            <Icon name="science" className="text-[16px]" /> {busy ? "Checking…" : result ? "Check again" : "Run dry run"}
          </button>
        </>
      }
    >
      <p className="text-body-sm text-on-surface-variant">Changes nothing. Calls 9PSB once for the wallet balance.</p>
      {error && <Alert tone="error">{error}</Alert>}
      {result && (
        <>
          {result.can_migrate ? (
            <Alert tone="success">Ready to migrate.</Alert>
          ) : (
            <Alert tone="error">
              Can&apos;t migrate yet.
              {result.blockers.length > 0 && <ul className="list-disc ml-5 mt-1">{result.blockers.map((b) => <li key={b}>{b}</li>)}</ul>}
            </Alert>
          )}
          {!result.switch_enabled && <Alert tone="warning">The master switch is off, so a real migration would be refused.</Alert>}
          <DetailGrid
            items={[
              { label: "Account number now", value: <span className="font-mono">{result.account_number}</span> },
              { label: "Old wallet", value: <span className="font-mono">{result.legacy_account_number}</span> },
              { label: "Wallet balance (9PSB)", value: <b className="tabular-nums">{formatMoney(result.wallet_balance)}</b> },
              { label: "Ledger balance (ours)", value: <b className="tabular-nums">{formatMoney(result.ledger_balance)}</b> },
              {
                label: "Difference",
                value: <span className={`tabular-nums font-bold ${result.balance_matches ? "text-[#2E7D32]" : "text-error"}`}>{formatMoney(result.difference)} {result.balance_matches ? "· within tolerance" : "· too big, would hold for review"}</span>,
              },
              { label: "Already has a virtual account", value: yes(result.had_virtual_account) },
              { label: "Will create a virtual account", value: yes(result.will_create_virtual_account) },
              { label: "Will email & push", value: yes(result.will_notify) },
            ]}
          />
        </>
      )}
    </Modal>
  );
}

function MigrateDialog({ customer, onClose, onDone, onError }: {
  customer: MigrationCustomerDetail;
  onClose: () => void;
  onDone: (res: { message: string; data: MigrationCustomerDetail }, stopAfter?: MigrationStep) => void;
  onError: (err: unknown) => void;
}) {
  const last = customer.migration?.step ? MIGRATION_STEPS.indexOf(customer.migration.step as MigrationStep) : -1;
  // Only later steps make sense: a finished step never runs again.
  const later = MIGRATION_STEPS.filter((_, i) => i > last && i < MIGRATION_STEPS.length - 1);
  const [stopAfter, setStopAfter] = useState<MigrationStep | "">("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const phrase = customer.account_number;

  const run = async () => {
    setBusy(true);
    try {
      const res = await runMigration(customer.user_id, typed.trim(), stopAfter || undefined);
      onDone(res, stopAfter || undefined);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={last >= 0 ? "Continue migration" : "Migrate customer"}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={busy || typed.trim() !== phrase} onClick={run}>
            {busy ? "Running…" : stopAfter ? `Run to “${STEP_LABEL[stopAfter]}”` : "Run to the end"}
          </button>
        </>
      }
    >
      <p className="text-body-sm">
        Outbound transfers pause for <b>{customer.name || customer.email}</b> until the migration finishes. Their balance in the app doesn&apos;t change.
      </p>
      <label className="block space-y-1">
        <span className="text-[10px] font-bold text-outline uppercase">Stop after</span>
        <select className={inputCls} value={stopAfter} onChange={(e) => setStopAfter(e.target.value as MigrationStep | "")}>
          <option value="">Don&apos;t stop: finish the migration</option>
          {later.map((s) => (
            <option key={s} value={s}>{STEP_LABEL[s]} ({s})</option>
          ))}
        </select>
        <span className="block text-[11px] text-outline">For testing: the customer stays locked until a later call finishes. Check the 9PSB portal after each step.</span>
      </label>
      <ConfirmPhrase phrase={phrase} value={typed} onChange={setTyped} label="Type the customer's current account number" />
    </Modal>
  );
}

const RESOLVE_TEXT: Record<ResolveAction, { title: string; body: string; button: string; noteRequired: boolean }> = {
  retry: { title: "Retry migration", body: "Continues from the step that stopped. A rolled-back migration starts again.", button: "Retry", noteRequired: false },
  mark_completed: {
    title: "Mark as completed",
    body: "Only if you've checked on 9PSB that the old wallet is empty (for example, a transfer 9PSB hadn't confirmed did go through). This finishes the migration without calling 9PSB.",
    button: "Mark completed",
    noteRequired: true,
  },
  release: { title: "Release customer", body: "Unlocks outbound transfers and puts the migration back to pending. The account number stays as it is.", button: "Release", noteRequired: true },
};

function ResolveDialog({ action, onClose, run, onDone, onError }: {
  action: ResolveAction;
  onClose: () => void;
  run: (note: string) => Promise<{ message: string; data: MigrationCustomerDetail }>;
  onDone: (res: { message: string; data: MigrationCustomerDetail }) => void;
  onError: (err: unknown) => void;
}) {
  const t = RESOLVE_TEXT[action];
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      onDone(await run(note.trim()));
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={t.title}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={busy || (t.noteRequired && !note.trim())} onClick={go}>{busy ? "Working…" : t.button}</button>
        </>
      }
    >
      <p className="text-body-sm">{t.body}</p>
      <NoteField value={note} onChange={setNote} required={t.noteRequired} />
    </Modal>
  );
}

function NoteField({ value, onChange, required }: { value: string; onChange: (v: string) => void; required: boolean }) {
  return (
    <label className="block space-y-1">
      <span className="text-[10px] font-bold text-outline uppercase">Note {required ? "(required)" : "(optional)"}</span>
      <textarea className={`${inputCls} min-h-20`} value={value} onChange={(e) => onChange(e.target.value)} placeholder="What you checked and why. Kept on the migration for audit." />
    </label>
  );
}

function SimpleConfirm<T>({ title, body, confirmLabel, onClose, run, onDone, onError }: {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  onClose: () => void;
  run: () => Promise<T>;
  onDone: (res: T) => void;
  onError: (err: unknown) => void;
}) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      onDone(await run());
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={busy} onClick={go}>{busy ? "Working…" : confirmLabel}</button>
        </>
      }
    >
      <p className="text-body-sm">{body}</p>
    </Modal>
  );
}

function RollbackDialog({ customer, onClose, onDone, onError }: {
  customer: MigrationCustomerDetail;
  onClose: () => void;
  onDone: (res: { message: string; data: MigrationCustomerDetail }) => void;
  onError: (err: unknown) => void;
}) {
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      onDone(await rollbackMigration(customer.user_id, note.trim()));
    } catch (err) {
      onError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Roll back migration"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnDanger} disabled={busy || typed !== "ROLLBACK" || !note.trim()} onClick={go}>{busy ? "Rolling back…" : "Roll back"}</button>
        </>
      }
    >
      <Alert tone="warning">
        Returns {formatMoney(customer.migration?.moved_amount ?? 0)} to old wallet <b className="font-mono">{customer.migration?.legacy_account_number || "—"}</b> (no fee), turns the wallet back on, and restores it as the customer&apos;s account number. Refused if they&apos;ve made any transaction since the migration started.
      </Alert>
      <NoteField value={note} onChange={setNote} required />
      <ConfirmPhrase phrase="ROLLBACK" value={typed} onChange={setTyped} />
    </Modal>
  );
}
