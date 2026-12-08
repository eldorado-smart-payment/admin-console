"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { MigrationActions, type Outcome } from "@/components/migrations/actions";
import { APP_LABEL, MigrationStatusTag, STEP_LABEL, StepTracker, needsSweep, runHref } from "@/components/migrations/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, DetailGrid, Loading, PageHeader, Panel, Tag, btnSecondary } from "@/components/ui/kit";
import { errorMessage, formatDateTime, formatMoney, labelize, toNumber } from "@/lib/format";
import {
  checkMigrationWallet, getMigrationCustomer, type MigrationLogEntry, type MigrationMove, type MigrationStep, type WalletCheck,
} from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

export default function MigrationCustomerPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const { data: c, setData, loading, error, reload } = useApi(() => getMigrationCustomer(id), `migration-customer:${id}`);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  if (loading && !c) return <Loading label="Loading customer..." />;
  if (error && !c) return <Alert tone="error">{error}</Alert>;
  if (!c) return null;

  const m = c.migration;
  const legacy = c.legacy_account_number || m?.legacy_account_number || "";

  return (
    <>
      <PageHeader
        crumbs={["Account migration", "Customers", c.name || c.email]}
        title={<span className="flex flex-wrap items-center gap-2">{c.name || c.email} <MigrationStatusTag migration={m} migrated={c.migrated} /></span>}
        description={`${c.email}${c.phone_number ? ` · ${c.phone_number}` : ""} · ${APP_LABEL[c.app] ?? c.app}`}
        actions={
          <>
            <Link href={`/users/${c.user_id}`} className={btnSecondary}><Icon name="person" className="text-[16px]" /> Customer profile</Link>
            <button className={btnSecondary} onClick={reload}><Icon name="refresh" className="text-[16px]" /> Refresh</button>
            <button className={btnSecondary} onClick={() => router.back()}><Icon name="arrow_back" className="text-[16px]" /> Back</button>
          </>
        }
      />

      {outcome && <Alert tone={outcome.tone} onClose={() => setOutcome(null)}>{outcome.text}</Alert>}
      {c.outbound_locked && (
        <Alert tone="warning">
          <b>Outbound transfers are paused</b> for this customer{c.lock_reason ? `: ${c.lock_reason}` : ""}. Finish the migration, or release them.
        </Alert>
      )}
      {m?.status === "needs_review" && <Alert tone="warning"><b>Needs review.</b> {m.last_error || "The balances didn't match (nothing was changed), or 9PSB didn't confirm a transfer."}</Alert>}
      {m?.status === "failed" && <Alert tone="error"><b>Failed</b>{m.step ? ` after “${STEP_LABEL[m.step as MigrationStep] ?? m.step}”` : ""}: {m.last_error || "unknown error"}. Retrying continues from the step that failed.</Alert>}
      {c.migrated && !legacy && <Alert tone="info"><b>New account.</b> This customer only ever had a virtual account, so there is no old wallet to move.</Alert>}
      {needsSweep(c) && !!legacy && <Alert tone="warning"><b>Migrated, but not verified.</b> The old wallet was never emptied or suspended. Use <b>Sweep old wallet</b>.</Alert>}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-6 items-start">
        <div className="xl:col-span-2 space-y-4 sm:space-y-6">
          <Panel title="Account">
            <div className="grid sm:grid-cols-2 gap-3 p-4">
              <AccountCard
                label="Account number now"
                number={c.account_number}
                sub={`${c.bank_name || "—"} · ${c.account_type || "—"}`}
                tone={c.migrated ? "new" : "plain"}
              />
              <AccountCard
                label="Old 9PSB wallet"
                number={legacy || "—"}
                sub={[m?.legacy_account_name, m?.legacy_bank_name].filter(Boolean).join(" · ") || "—"}
                tone="old"
                badge={c.wallet_status ? <Tag tone={c.wallet_status.toUpperCase() === "SUSPENDED" ? "grey" : "green"}>{c.wallet_status}</Tag> : undefined}
              />
            </div>
            <DetailGrid
              items={[
                { label: "Migrated", value: c.migrated ? formatDateTime(c.date_migrated) : "No" },
                { label: "Previous account type", value: m?.previous_account_type || "—" },
                { label: "Had a virtual account already", value: m ? (m.had_virtual_account ? "Yes" : "No") : "—" },
                { label: "Trigger", value: m?.trigger ? labelize(m.trigger) : "—" },
                { label: "Run", value: m?.run_id ? <Link className="text-secondary font-bold hover:underline" href={runHref(m.run_id)}>#{m.run_id}</Link> : "—" },
                { label: "Initiated by", value: m?.initiated_by || "—" },
                { label: "Attempts", value: m ? String(m.attempts) : "—" },
                { label: "Started", value: formatDateTime(m?.started_at) },
                { label: "Completed", value: formatDateTime(m?.completed_at) },
                { label: "Customer notified", value: formatDateTime(m?.notified_at) },
              ]}
            />
          </Panel>

          <Balances wallet={m?.wallet_balance_before ?? null} ledger={m?.ledger_balance_before ?? null} moved={m?.moved_amount ?? null} ledgerNow={c.ledger_balance ?? null} userId={c.user_id} hasLegacy={!!legacy} />

          <Panel title={`Transfers off the old wallet (${m?.moves?.length ?? 0})`}>
            <DataTable columns={moveColumns} rows={m?.moves ?? []} rowKey={(mv, i) => String(mv.id ?? i)} empty="No money has been moved off the old wallet." />
          </Panel>

          <Panel title="Step log">
            <DataTable columns={logColumns} rows={m?.log ?? []} rowKey={(_, i) => String(i)} empty="No steps recorded yet." />
          </Panel>

          {(m?.review_note || m?.reviewed_by) && (
            <Panel title="Review">
              <DetailGrid
                items={[
                  { label: "Note", value: m?.review_note || "—" },
                  { label: "Reviewed by", value: m?.reviewed_by || "—" },
                  { label: "Reviewed at", value: formatDateTime(m?.reviewed_at) },
                ]}
              />
            </Panel>
          )}
        </div>

        <div className="space-y-4 sm:space-y-6 xl:sticky xl:top-4">
          <MigrationActions
            customer={c}
            onOutcome={setOutcome}
            onUpdated={({ customer, migration }) => {
              if (customer) setData(customer);
              else if (migration !== undefined) setData((prev) => (prev ? { ...prev, migration } : prev));
              // Refresh the rest (lock, wallet status, account number) from the server.
              reload();
            }}
          />
          <Panel title="Steps">
            <StepTracker migration={m} />
          </Panel>
        </div>
      </div>
    </>
  );
}

function AccountCard({ label, number, sub, tone, badge }: { label: string; number: string; sub: string; tone: "new" | "old" | "plain"; badge?: React.ReactNode }) {
  const cls = tone === "new" ? "border-[#a5d6a7] bg-[#F1F8E9]" : tone === "old" ? "border-outline-variant bg-surface-container-lowest" : "border-outline-variant";
  return (
    <div className={`rounded-lg border p-3 ${cls}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] uppercase font-bold tracking-wider text-outline">{label}</p>
        {badge}
      </div>
      <p className="font-mono text-body-lg font-bold text-primary tracking-wider select-all">{number || "—"}</p>
      <p className="text-[11px] text-on-surface-variant">{sub}</p>
    </div>
  );
}

/** Balances captured when the migration started, and a live check of the old wallet. */
function Balances({ wallet, ledger, moved, ledgerNow, userId, hasLegacy }: {
  wallet: string | null;
  ledger: string | null;
  moved: string | null;
  ledgerNow: string | null;
  userId: number;
  hasLegacy: boolean;
}) {
  const [live, setLive] = useState<WalletCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      setLive(await checkMigrationWallet(userId));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const diff = wallet !== null && ledger !== null ? (toNumber(wallet) ?? 0) - (toNumber(ledger) ?? 0) : null;
  const liveWallet = toNumber(live?.wallet_balance);
  return (
    <Panel
      title="Balances"
      actions={
        <button className={btnSecondary} disabled={busy || !hasLegacy} onClick={check}>
          <Icon name="account_balance_wallet" className="text-[16px]" /> {busy ? "Asking 9PSB…" : live ? "Check again" : "Check old wallet now"}
        </button>
      }
    >
      <div className="p-4 space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Figure label="Wallet at start (9PSB)" value={wallet} />
          <Figure label="Ledger at start (ours)" value={ledger} />
          <Figure label="Difference" value={diff === null ? null : String(diff)} tone={diff !== null && Math.abs(diff) > 0.005 ? "bad" : "good"} />
          <Figure label="Moved to operational" value={moved} />
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        {live && (
          <div className={`rounded-lg border p-3 text-body-sm ${live.error ? "border-red-200 bg-error-container" : liveWallet && liveWallet > 0 ? "border-[#f0bf56] bg-[#FFF8E1]" : "border-[#a5d6a7] bg-[#F1F8E9]"}`}>
            <p className="font-bold text-primary flex items-center gap-1.5"><Icon name="bolt" className="text-[16px]" /> Live from 9PSB · <span className="font-mono">{live.legacy_account_number}</span></p>
            {live.error ? (
              <p className="text-error">{live.error}</p>
            ) : (
              <p>
                Old wallet holds <b className="tabular-nums">{formatMoney(live.wallet_balance)}</b> · our ledger says <b className="tabular-nums">{formatMoney(live.ledger_balance ?? ledgerNow)}</b>
                {liveWallet !== null && liveWallet > 0 ? " · money is still sitting in the old wallet." : " · the old wallet is empty."}
              </p>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

function Figure({ label, value, tone }: { label: string; value: string | null; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-lg border border-outline-variant p-3">
      <p className="text-[10px] uppercase font-bold tracking-wider text-outline">{label}</p>
      <p className={`text-body-lg font-bold tabular-nums ${tone === "bad" ? "text-error" : tone === "good" ? "text-[#2E7D32]" : "text-primary"}`}>{value === null ? "—" : formatMoney(value)}</p>
    </div>
  );
}

const pick = (row: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) if (row[k] !== undefined && row[k] !== null && row[k] !== "") return row[k];
  return undefined;
};

const moveColumns = [
  { key: "created_at", header: "When", className: "whitespace-nowrap", render: (mv: MigrationMove) => formatDateTime(pick(mv, "created_at", "at", "time")) },
  { key: "kind", header: "Kind", render: (mv: MigrationMove) => { const k = pick(mv, "kind", "type", "reason"); return k ? labelize(String(k)) : "—"; } },
  { key: "amount", header: "Amount", align: "right" as const, className: "tabular-nums whitespace-nowrap font-bold", render: (mv: MigrationMove) => formatMoney(pick(mv, "amount")) },
  { key: "reference", header: "9PSB reference", render: (mv: MigrationMove) => <span className="font-mono text-[12px]">{String(pick(mv, "provider_reference", "reference", "psb_reference") ?? "—")}</span> },
  { key: "status", header: "Status", render: (mv: MigrationMove) => <Tag value={String(pick(mv, "status") ?? "")} /> },
];

const logColumns = [
  { key: "at", header: "When", className: "whitespace-nowrap", render: (l: MigrationLogEntry) => formatDateTime(pick(l, "at", "time", "created_at", "timestamp")) },
  {
    key: "step",
    header: "Step",
    render: (l: MigrationLogEntry) => {
      const s = String(pick(l, "step") ?? "");
      return s ? <span>{STEP_LABEL[s as MigrationStep] ?? labelize(s)}</span> : "—";
    },
  },
  { key: "result", header: "Result", render: (l: MigrationLogEntry) => <Tag value={String(pick(l, "result", "status", "outcome") ?? "")} /> },
  {
    key: "message",
    header: "Detail",
    className: "text-[12px]",
    render: (l: MigrationLogEntry) => {
      const msg = pick(l, "message", "detail", "error", "note");
      return msg === undefined ? "—" : typeof msg === "string" ? msg : <code className="text-[11px] break-all">{JSON.stringify(msg)}</code>;
    },
  },
];
