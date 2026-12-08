"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Donut, countFormat } from "@/components/finance/charts";
import { StackBar, orNull403 } from "@/components/hubs/parts";
import { SwitchesPanel, UpgradeNoticesPanel } from "@/components/migrations/controls";
import { APP_LABEL, HOW_LABEL, OpenRunCard, STATUS_COLOR, STATUS_LABEL, usePoll } from "@/components/migrations/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, Loading, PageHeader, Panel, StatCard, btnPrimary, btnSecondary } from "@/components/ui/kit";
import { formatCount, formatMoney } from "@/lib/format";
import { MIGRATED_HOW, MIGRATION_APPS, MIGRATION_STATUSES, getMigrationSummary, type MigrationSummary } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

const APP_COLORS = { v2: "#1e3a8a", v1: "#c08a00", dormant: "#94a3b8" };
const HOW_COLORS = { migration: "#2e7d32", old_endpoint: "#f59e0b", new_account: "#0284c7" };

export default function MigrationsOverviewPage() {
  const { data, setData, loading, error, reload } = useApi(() => orNull403(getMigrationSummary), "migration-summary");
  usePoll(reload, !!data?.open_run);

  return (
    <>
      <PageHeader
        crumbs={["Terminal", "Account migration"]}
        title="Account migration"
        description="Moving every customer from their 9PSB wallet to a static virtual account. Their balance in the app doesn't change; their account number does."
        actions={
          <>
            <Link href="/migrations/customers" className={btnSecondary}><Icon name="person_search" className="text-[16px]" /> Find a customer</Link>
            <Link href="/migrations/runs" className={btnPrimary}><Icon name="playlist_play" className="text-[16px]" /> Batch runs</Link>
          </>
        }
      />

      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : data === null && !loading ? (
        <Alert tone="info">Account migration needs the <b>view account migration</b> permission. Ask a superadmin to grant it.</Alert>
      ) : !data ? (
        <Loading label="Loading migration status..." />
      ) : (
        <Body s={data} onChange={(next) => setData(next)} reload={reload} />
      )}
    </>
  );
}

function Body({ s, onChange, reload }: { s: MigrationSummary; onChange: (s: MigrationSummary) => void; reload: () => void }) {
  const router = useRouter();
  const pct = s.accounts > 0 ? (s.migrated / s.accounts) * 100 : 0;
  const review = s.by_status.needs_review ?? 0;
  const failed = s.by_status.failed ?? 0;
  const locked = s.by_status.in_progress ?? 0;

  return (
    <div className="space-y-4 sm:space-y-6">
      {!s.settings.enabled && (
        <Alert tone="warning">Migrations are <b>disabled</b>. Nothing will migrate (staff, batch runs or sign-ins) until the master switch below is on.</Alert>
      )}
      {s.open_run && <OpenRunCard run={s.open_run} onChanged={(run) => { onChange({ ...s, open_run: run.status === "running" || run.status === "paused" ? run : null }); reload(); }} />}

      <div className="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3">
        <StatCard label="Customer accounts" value={formatCount(s.accounts)} />
        <Link href="/migrations/migrated" className="block hover:opacity-90">
          <StatCard
            label="Migrated"
            value={formatCount(s.migrated)}
            sub={s.migrated_by_how ? `${pct.toFixed(1)}% · ${formatCount(s.migrated_by_how.migration ?? 0)} moved, ${formatCount(s.migrated_by_how.new_account ?? 0)} new →` : `${pct.toFixed(1)}% of accounts →`}
            tone="good"
          />
        </Link>
        <StatCard label="Not migrated" value={formatCount(s.not_migrated)} />
        <StatCard label="Needs review" value={formatCount(review)} sub="Stopped, waiting for someone" tone={review > 0 ? "warn" : undefined} />
        <StatCard label="Failed" value={formatCount(failed)} sub="Retry continues from the failed step" tone={failed > 0 ? "bad" : undefined} />
        <StatCard label="Moved to operational" value={formatMoney(s.moved_total)} sub="Total moved off old wallets" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-6">
        <div className="xl:col-span-2 space-y-4 sm:space-y-6">
          <Panel title="Progress">
            <div className="p-4 space-y-5">
              <div>
                <div className="flex justify-between text-[12px] mb-1.5">
                  <span className="font-bold text-primary">Accounts migrated</span>
                  <span className="tabular-nums font-bold">{pct.toFixed(1)}%</span>
                </div>
                <StackBar
                  parts={[
                    ...(s.migrated_by_how
                      ? MIGRATED_HOW.map((h) => ({ key: h, label: `Migrated · ${HOW_LABEL[h].label}`, value: s.migrated_by_how?.[h] ?? 0, color: HOW_COLORS[h] }))
                      : [{ key: "migrated", label: "Migrated", value: s.migrated, color: "#2e7d32" }]),
                    ...MIGRATION_APPS.map((a) => ({ key: a, label: `Not migrated · ${APP_LABEL[a]}`, value: s.not_migrated_by_app[a] ?? 0, color: APP_COLORS[a] })),
                  ]}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {MIGRATION_APPS.map((a) => (
                  <Link
                    key={a}
                    href={`/migrations/customers?state=not_migrated&app=${a}`}
                    className="rounded-lg border border-outline-variant p-3 hover:border-secondary transition-colors"
                  >
                    <p className="text-[10px] uppercase font-bold tracking-wider text-outline flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm" style={{ background: APP_COLORS[a] }} /> {APP_LABEL[a]}
                    </p>
                    <p className="text-body-lg font-bold tabular-nums text-primary">{formatCount(s.not_migrated_by_app[a] ?? 0)}</p>
                    <p className="text-[11px] text-on-surface-variant">not migrated →</p>
                  </Link>
                ))}
              </div>
              <p className="text-[11px] text-outline">
                Which app a customer uses is based on sign-ins in the last {formatCount(s.settings.active_days)} days.
              </p>
            </div>
          </Panel>

          <Panel title="Attempts by status" actions={<span className="text-[11px] text-outline">Click a status to list those customers</span>}>
            <div className="p-4">
              <Donut
                items={MIGRATION_STATUSES.map((st) => ({ key: st, label: STATUS_LABEL[st], value: s.by_status[st] ?? 0, color: STATUS_COLOR[st] }))}
                onPick={(st) => router.push(`/migrations/customers?state=${st === "completed" ? "migrated" : st}`)}
                format={countFormat}
                centerLabel="Attempts"
              />
            </div>
          </Panel>
        </div>

        <div className="space-y-4 sm:space-y-6">
          <AttentionPanel s={s} review={review} failed={failed} locked={locked} />
          <SwitchesPanel settings={s.settings} onChange={(settings) => { onChange({ ...s, settings }); reload(); }} />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-6">
        <Rollout s={s} />
        <div className="space-y-4 sm:space-y-6">
          <WhoPanel />
          <UpgradeNoticesPanel v1Count={s.not_migrated_by_app.v1 ?? null} />
        </div>
      </div>
    </div>
  );
}

function AttentionPanel({ s, review, failed, locked }: { s: MigrationSummary; review: number; failed: number; locked: number }) {
  const items = [
    s.migrated_unverified > 0 && {
      key: "unverified",
      tone: "warn",
      title: `${formatCount(s.migrated_unverified)} migrated but not verified`,
      text: "Moved by the old in-app endpoint; their old wallet was never emptied or suspended. Sweep each one.",
      href: "/migrations/migrated?how=old_endpoint",
      action: "Sweep",
    },
    review > 0 && { key: "review", tone: "warn", title: `${formatCount(review)} need review`, text: "Balances didn't match (nothing changed), or 9PSB didn't confirm a transfer.", href: "/migrations/customers?state=needs_review", action: "Review" },
    failed > 0 && { key: "failed", tone: "bad", title: `${formatCount(failed)} failed`, text: "An error stopped them. Retrying continues from the step that failed.", href: "/migrations/customers?state=failed", action: "Retry" },
    locked > 0 && { key: "locked", tone: "info", title: `${formatCount(locked)} in progress`, text: "Outbound transfers are paused for these customers until the migration finishes or is released.", href: "/migrations/customers?state=in_progress", action: "See" },
  ].filter(Boolean) as { key: string; tone: "warn" | "bad" | "info"; title: string; text: string; href: string; action: string }[];

  const ring = { warn: "bg-[#FFF3E0] text-[#B26A00]", bad: "bg-[#FFEBEE] text-[#C62828]", info: "bg-[#E3F2FD] text-[#1565C0]" };
  const icon = { warn: "warning", bad: "error", info: "lock_clock" };
  return (
    <Panel title="Needs attention">
      {items.length === 0 ? (
        <p className="p-4 text-body-sm text-on-surface-variant flex items-center gap-2"><Icon name="check_circle" className="text-[#2E7D32]" /> Nothing waiting for review.</p>
      ) : (
        <ul className="divide-y divide-outline-variant">
          {items.map((i) => (
            <li key={i.key} className="px-4 py-3 flex gap-3">
              <span className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center ${ring[i.tone]}`}><Icon name={icon[i.tone]} className="text-[18px]" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-body-sm font-bold text-primary">{i.title}</p>
                <p className="text-[12px] text-on-surface-variant">{i.text}</p>
              </div>
              <Link href={i.href} className="self-center text-[12px] font-bold text-secondary hover:underline whitespace-nowrap">{i.action} →</Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** The contract's suggested rollout, ticking off what the switches and counts already show. */
function Rollout({ s }: { s: MigrationSummary }) {
  const anyDone = (s.by_status.completed ?? 0) > 0;
  const steps = [
    { done: s.settings.enabled, title: "Turn on migrations only", text: "Leave “Migrate on sign-in” off for now." },
    { done: anyDone, title: "Migrate one test customer", text: "Dry run, then step by step, checking the 9PSB portal after each step. Then finish it.", href: "/migrations/customers", action: "Pick a customer" },
    { done: false, title: "Run a small batch", text: "Specific customers, or “Active on v2” with a limit of 20.", href: "/migrations/runs", action: "New run" },
    { done: s.settings.on_login, title: "Turn on “Migrate on sign-in”", text: "Customers on the new app move when they sign in." },
    { done: false, title: "Send upgrade notices to old-app customers", text: "So v1-only customers update before they're moved." },
    { done: s.not_migrated === 0, title: "Batch v2 active, then dormant, then everyone", text: "Watch each run's failures before starting the next.", href: "/migrations/runs", action: "Runs" },
  ];
  return (
    <Panel title="Suggested rollout">
      <ol className="divide-y divide-outline-variant">
        {steps.map((st, i) => (
          <li key={st.title} className="px-4 py-3 flex gap-3">
            <span className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-[11px] font-bold ${st.done ? "bg-[#2E7D32] text-white" : "bg-surface-container text-on-surface-variant"}`}>
              {st.done ? <Icon name="check" className="text-[14px]" /> : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-body-sm font-bold ${st.done ? "text-on-surface-variant line-through decoration-1" : "text-primary"}`}>{st.title}</p>
              <p className="text-[12px] text-on-surface-variant">{st.text}</p>
            </div>
            {st.href && <Link href={st.href} className="self-center text-[12px] font-bold text-secondary hover:underline whitespace-nowrap">{st.action} →</Link>}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** Who the backend moves, and when (contract: "Who gets migrated, and when"). */
function WhoPanel() {
  const rows = [
    { icon: "login", title: "Existing customers on a 9PSB wallet", text: "Migrated when they sign in on the new app (v2) while both switches are on. Staff can also migrate them one at a time or in batch runs." },
    { icon: "verified_user", title: "New customers on the new app", text: "Get a virtual account when their KYC (liveness) is approved, and are marked migrated then. Nothing moves and no email is sent. Older ones are marked at their next v2 sign-in, even with the switches off." },
    { icon: "block", title: "KYC never replaces a wallet number", text: "Customers who already have a 9PSB wallet are only moved by the migration." },
  ];
  return (
    <Panel title="Who gets migrated, and when">
      <ul className="divide-y divide-outline-variant">
        {rows.map((r) => (
          <li key={r.title} className="px-4 py-3 flex gap-3">
            <Icon name={r.icon} className="text-secondary text-[20px] mt-0.5" />
            <div className="min-w-0">
              <p className="text-body-sm font-bold text-primary">{r.title}</p>
              <p className="text-[12px] text-on-surface-variant">{r.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
