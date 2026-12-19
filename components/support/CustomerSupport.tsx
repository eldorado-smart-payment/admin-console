"use client";

/**
 * Customer support on the customer page (staff_admin_parity_api_contract.md §6): sign-in history,
 * sessions, one-time codes, where transactions were made, and the support actions.
 */
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Chips } from "@/components/hubs/parts";
import { ReasonModal, writeError } from "@/components/support/parts";
import { Icon } from "@/components/ui/Icon";
import {
  BOOL_OPTIONS, DataTable, DetailGrid, Field, FilterBar, NoticeBar, Pager, Panel, SelectField, Tag, TextField, btnDanger, btnLink, btnSecondary,
  inputCls, type Column, type Notice,
} from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import {
  LOGIN_STATUSES, getCustomerLocation, listCustomerLogins, listCustomerOtps, listCustomerSessions, listTransactionLocations, normalisePhone,
  revokeCustomerSessions, setOutboundLock, updateCustomerProfile, type CustomerOtp, type CustomerSession, type DeviceContext, type LoginActivity,
  type TransactionLocation,
} from "@/lib/supportApi";
import { useApi, useFilters } from "@/lib/useApi";

// ─── Cells ──────────────────────────────────────────────────────────────────

const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

function DeviceCell({ row }: { row: DeviceContext }) {
  return (
    <div className="min-w-0">
      <p className="truncate max-w-[14rem]">{join(row.device, row.os, row.browser) || "—"}</p>
      <p className="text-[11px] text-outline">{join(row.app_version && `App ${row.app_version}`, row.ip_address)}</p>
    </div>
  );
}

function PlaceCell({ row }: { row: DeviceContext }) {
  return (
    <div className="min-w-0">
      <p>{join(row.city, row.country) || "—"}</p>
      <p className="text-[11px] text-outline flex items-center gap-1">
        {row.isp}
        {row.is_proxy && <Tag tone="red">Proxy or VPN</Tag>}
      </p>
    </div>
  );
}

/** The risk signals the server sets, as short tags. */
export function riskSignals(row: DeviceContext): string[] {
  const out: string[] = [];
  if (row.is_new_device) out.push("New device");
  if (row.is_new_country) out.push("New country");
  if (row.is_new_ip) out.push("New IP");
  if (row.impossible_travel) out.push("Impossible travel");
  const flags = row.risk_flags;
  if (Array.isArray(flags)) for (const f of flags) if (f && !out.includes(String(f))) out.push(String(f).replace(/_/g, " "));
  return out;
}

function RiskCell({ row }: { row: DeviceContext }) {
  const score = typeof row.risk_score === "number" ? row.risk_score : null;
  const signals = riskSignals(row);
  return (
    <div className="flex flex-wrap items-center gap-1 max-w-[16rem]">
      {score !== null && <Tag tone={score >= 70 ? "red" : score >= 40 ? "amber" : "green"}>{score}</Tag>}
      {signals.map((s) => (
        <Tag key={s} tone="amber">{s}</Tag>
      ))}
      {score === null && !signals.length && <span className="text-outline">—</span>}
    </div>
  );
}

const when = (r: { created_at?: string | null; timestamp?: string | null }) => formatDateTime(r.created_at ?? r.timestamp);

// ─── Activity panel ─────────────────────────────────────────────────────────

const TABS = [
  { value: "logins", label: "Sign-ins" },
  { value: "sessions", label: "Sessions" },
  { value: "otps", label: "Codes sent" },
  { value: "locations", label: "Transaction locations" },
] as const;
type TabValue = (typeof TABS)[number]["value"];

/** Sign-in history, sessions, codes and transaction locations, one tab at a time. */
export function CustomerActivity({ userId }: { userId: number | string }) {
  const [tab, setTab] = useState<TabValue>("logins");
  return (
    <Panel title="Security and activity">
      <LastLocation userId={userId} />
      <div className="flex gap-1 overflow-x-auto border-b border-outline-variant px-3" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => setTab(t.value)}
            className={`px-3 py-2 text-body-sm whitespace-nowrap border-b-2 -mb-px ${
              tab === t.value ? "border-secondary text-primary font-bold" : "border-transparent text-on-surface-variant hover:text-primary"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "logins" && <Logins userId={userId} />}
      {tab === "sessions" && <Sessions userId={userId} />}
      {tab === "otps" && <Otps userId={userId} />}
      {tab === "locations" && <TxnLocations userId={userId} />}
    </Panel>
  );
}

const noAccess = (error: string | null, what: string) => (error && /permission|forbidden|not allowed/i.test(error) ? `You don't have permission to see ${what}.` : error);

function LastLocation({ userId }: { userId: number | string }) {
  const loc = useApi(() => getCustomerLocation(userId), `customer-location:${userId}`);
  if (loc.loading && !loc.data) return null;
  if (loc.error) return null;
  const l = loc.data;
  return (
    <div className="border-b border-outline-variant">
      <p className="px-4 pt-3 text-[10px] font-bold text-outline uppercase">Last known sign-in</p>
      {l ? (
        <DetailGrid
          items={[
            { label: "Where", value: <PlaceCell row={l} /> },
            { label: "Device", value: <DeviceCell row={l} /> },
            { label: "Risk", value: <RiskCell row={l} /> },
            ...(typeof l.updated_at === "string" || typeof l.created_at === "string"
              ? [{ label: "When", value: formatDateTime((l.updated_at ?? l.created_at) as string) }]
              : []),
          ]}
        />
      ) : (
        <p className="px-4 pb-3 text-body-sm text-outline">No sign-in recorded yet.</p>
      )}
    </div>
  );
}

const loginColumns: Column<LoginActivity>[] = [
  { key: "when", header: "When", className: "whitespace-nowrap", render: when },
  {
    key: "status",
    header: "Result",
    render: (r) => (
      <div>
        <Tag tone={r.status === "SUCCESS" ? "green" : r.status === "BLOCKED" ? "red" : "amber"}>{r.status ?? "—"}</Tag>
        {r.failure_reason && <p className="text-[11px] text-outline">{r.failure_reason}</p>}
      </div>
    ),
  },
  { key: "channel", header: "Channel", render: (r) => r.channel || "—" },
  { key: "device", header: "Device", render: (r) => <DeviceCell row={r} /> },
  { key: "place", header: "Where", render: (r) => <PlaceCell row={r} /> },
  { key: "risk", header: "Risk", render: (r) => <RiskCell row={r} /> },
];

function Logins({ userId }: { userId: number | string }) {
  const { filters, set, reset, page, setPage } = useFilters({ status: "", channel: "", min_risk: "", flagged: "" });
  const query = { ...filters, page, page_size: 20 };
  const list = useApi(() => listCustomerLogins(userId, query), `customer-logins:${userId}:${JSON.stringify(query)}`);
  return (
    <>
      <FilterBar onReset={reset}>
        <SelectField label="Result" value={filters.status} onChange={(v) => set("status", v)} options={LOGIN_STATUSES.map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() }))} className="w-32" />
        <TextField label="Channel" value={filters.channel} onChange={(v) => set("channel", v)} className="w-32" />
        <TextField label="Risk at least" type="number" value={filters.min_risk} onChange={(v) => set("min_risk", v)} placeholder="0–100" className="w-28" />
        <SelectField label="Flagged" value={filters.flagged} onChange={(v) => set("flagged", v)} options={[{ value: "true", label: "Flagged only" }]} className="w-32" />
      </FilterBar>
      <DataTable
        columns={loginColumns}
        rows={list.data?.data ?? []}
        rowKey={(r) => r.id}
        loading={list.loading}
        error={noAccess(list.error, "sign-in history")}
        empty="No sign-ins match."
        rowClassName={(r) => (riskSignals(r).length || (r.risk_score ?? 0) >= 70 ? "bg-[#FFF8E1] hover:bg-[#FFECB3]" : undefined)}
      />
      <Pager meta={list.data} onPage={setPage} />
    </>
  );
}

function Sessions({ userId }: { userId: number | string }) {
  const [live, setLive] = useState("true");
  const { page, setPage } = useFilters({});
  const query = { live: live || undefined, page, page_size: 20 };
  const list = useApi(() => listCustomerSessions(userId, query), `customer-sessions:${userId}:${JSON.stringify(query)}`);
  const [revoking, setRevoking] = useState<CustomerSession | "all" | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const columns: Column<CustomerSession>[] = [
    { key: "created_at", header: "Signed in", className: "whitespace-nowrap", render: (s) => formatDateTime(s.created_at) },
    { key: "last", header: "Last used", className: "whitespace-nowrap", render: (s) => formatDateTime(s.last_used_at) },
    { key: "device", header: "Device", render: (s) => join(s.device, s.ip_address) || "—" },
    { key: "state", header: "State", render: (s) => ((s.is_live ?? s.is_active) ? <Tag tone="green">Active</Tag> : <Tag tone="grey">Ended</Tag>) },
    {
      key: "revoke",
      header: "",
      align: "right",
      render: (s) => ((s.is_live ?? s.is_active) ? <button className={btnLink} onClick={() => setRevoking(s)}>Sign out</button> : null),
    },
  ];

  return (
    <>
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <div className="p-3 flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant">
        <Chips label="Show" value={live} onChange={setLive} options={[{ value: "true", label: "Active" }, { value: "", label: "All" }]} />
        <button className={btnDanger} onClick={() => setRevoking("all")}>
          <Icon name="logout" className="text-[16px]" /> Sign out everywhere
        </button>
      </div>
      <p className="px-4 pt-2 text-[11px] text-outline">Session tokens are never shown.</p>
      <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(s) => s.id} loading={list.loading} error={noAccess(list.error, "sessions")} empty="No sessions." />
      <Pager meta={list.data} onPage={setPage} />
      {revoking && (
        <ReasonModal
          title={revoking === "all" ? "Sign the customer out everywhere" : "Sign out this session"}
          button="Sign out"
          danger
          effect={<p>The customer is signed out straight away and has to sign in again on {revoking === "all" ? "every device" : "that device"}.</p>}
          onSubmit={async (reason) =>
            (await revokeCustomerSessions(userId, revoking === "all" ? { all: true } : { session_id: revoking.id }, reason)).message || "Signed out"
          }
          onClose={() => setRevoking(null)}
          onDone={(text) => {
            setRevoking(null);
            setNotice({ tone: "success", text });
            list.reload();
          }}
        />
      )}
    </>
  );
}

const otpColumns: Column<CustomerOtp>[] = [
  { key: "created_at", header: "Sent", className: "whitespace-nowrap", render: (o) => formatDateTime(o.created_at) },
  { key: "type", header: "For", render: (o) => (o.type ? String(o.type).replace(/_/g, " ") : "—") },
  { key: "state", header: "State", render: (o) => <Tag tone={o.state === "active" ? "blue" : o.state === "used" ? "green" : "grey"}>{o.state}</Tag> },
  { key: "expires_at", header: "Expires", className: "whitespace-nowrap", render: (o) => formatDateTime(o.expires_at) },
];

function Otps({ userId }: { userId: number | string }) {
  const { filters, set, reset, page, setPage } = useFilters({ type: "" });
  const query = { ...filters, page, page_size: 20 };
  const list = useApi(() => listCustomerOtps(userId, query), `customer-otps:${userId}:${JSON.stringify(query)}`);
  return (
    <>
      <FilterBar onReset={reset}>
        <TextField label="Type" value={filters.type} onChange={(v) => set("type", v)} className="w-40" />
        <p className="text-[11px] text-outline pb-2">The codes themselves are never shown.</p>
      </FilterBar>
      <DataTable columns={otpColumns} rows={list.data?.data ?? []} rowKey={(o) => o.id} loading={list.loading} error={noAccess(list.error, "one-time codes")} empty="No codes sent." />
      <Pager meta={list.data} onPage={setPage} />
    </>
  );
}

const locationColumns: Column<TransactionLocation>[] = [
  { key: "when", header: "When", className: "whitespace-nowrap", render: when },
  {
    key: "transaction_id",
    header: "Transaction",
    render: (r) =>
      r.transaction_id ? (
        <Link href={`/transactions/${encodeURIComponent(r.transaction_id)}`} className="font-mono text-[12px] text-secondary font-bold hover:underline">
          {r.transaction_id}
        </Link>
      ) : "—",
  },
  { key: "device", header: "Device", render: (r) => <DeviceCell row={r} /> },
  {
    key: "place",
    header: "Where",
    render: (r) => (
      <div>
        <PlaceCell row={r} />
        {(r.gps_ip_mismatch ?? r.mismatch) && <Tag tone="red">GPS and IP disagree</Tag>}
      </div>
    ),
  },
  { key: "risk", header: "Risk", render: (r) => <RiskCell row={r} /> },
];

function TxnLocations({ userId }: { userId: number | string }) {
  const { filters, set, reset, page, setPage } = useFilters({ transaction_id: "", mismatch: "", min_risk: "" });
  const query = { ...filters, page, page_size: 20 };
  const list = useApi(() => listTransactionLocations(userId, query), `customer-txn-locations:${userId}:${JSON.stringify(query)}`);
  return (
    <>
      <FilterBar onReset={reset}>
        <TextField label="Transaction id" value={filters.transaction_id} onChange={(v) => set("transaction_id", v)} className="w-48" />
        <SelectField label="GPS and IP disagree" value={filters.mismatch} onChange={(v) => set("mismatch", v)} options={BOOL_OPTIONS.filter((o) => o.value === "true")} className="w-40" />
        <TextField label="Risk at least" type="number" value={filters.min_risk} onChange={(v) => set("min_risk", v)} placeholder="0–100" className="w-28" />
      </FilterBar>
      <DataTable columns={locationColumns} rows={list.data?.data ?? []} rowKey={(r) => r.id} loading={list.loading} error={noAccess(list.error, "transaction locations")} empty="No transactions match." />
      <Pager meta={list.data} onPage={setPage} />
    </>
  );
}

// ─── Actions ────────────────────────────────────────────────────────────────

type Action = "profile" | "lock" | null;

/** Edit profile and outgoing-money lock. `onChanged` reloads the customer. */
export function CustomerSupportActions({ userId, name, email, phone, onChanged }: {
  userId: number | string;
  name: string;
  email: string;
  phone: string;
  onChanged: () => void;
}) {
  const [action, setAction] = useState<Action>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const done = (text: string) => {
    setAction(null);
    setNotice({ tone: "success", text });
    onChanged();
  };
  return (
    <div className="space-y-2">
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <button className={`${btnSecondary} w-full justify-center`} onClick={() => setAction("profile")}>
        <Icon name="edit" className="text-[16px]" /> Edit profile
      </button>
      <button className={`${btnSecondary} w-full justify-center`} onClick={() => setAction("lock")}>
        <Icon name="lock" className="text-[16px]" /> Lock or unlock outgoing money
      </button>
      {action === "profile" && <ProfileModal userId={userId} name={name} email={email} phone={phone} onClose={() => setAction(null)} onDone={done} />}
      {action === "lock" && <LockModal userId={userId} onClose={() => setAction(null)} onDone={done} />}
    </div>
  );
}

function ProfileModal({ userId, name, email, phone, onClose, onDone }: {
  userId: number | string;
  name: string;
  email: string;
  phone: string;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const [first0, ...rest] = (name || "").trim().split(/\s+/);
  const start = { first_name: first0 ?? "", last_name: rest.join(" "), email: email ?? "", phone_number: phone ?? "" };
  const [form, setForm] = useState(start);
  const [clearDevice, setClearDevice] = useState(false);
  const changes = Object.fromEntries(
    (Object.keys(form) as (keyof typeof form)[])
      .filter((k) => form[k].trim() !== start[k].trim())
      .map((k) => [k, k === "email" ? form[k].trim().toLowerCase() : k === "phone_number" ? normalisePhone(form[k]) : form[k].trim()]),
  );
  const contactChanged = "email" in changes || "phone_number" in changes;
  const field = (key: keyof typeof form, label: string, hint?: ReactNode) => (
    <Field label={label} hint={hint}>
      <input className={inputCls} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </Field>
  );

  return (
    <ReasonModal
      title="Edit customer profile"
      button="Save changes"
      ready={Object.keys(changes).length > 0 || clearDevice}
      effect={contactChanged ? <p>The customer is told when their email or phone number changes.</p> : undefined}
      failure={(err) =>
        err instanceof ApiError && err.status === 403
          ? "This is a staff account. Only the owner or the superadmin can edit it here; use Admin users instead."
          : writeError(err, "Couldn't save the profile")
      }
      onSubmit={async (reason) => (await updateCustomerProfile(userId, { ...changes, ...(clearDevice ? { clear_device: true } : {}), reason })).message || "Profile updated"}
      onClose={onClose}
      onDone={onDone}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {field("first_name", "First name")}
        {field("last_name", "Last name")}
      </div>
      {field("email", "Email", "Saved in lower case.")}
      {field(
        "phone_number",
        "Phone",
        "phone_number" in changes ? <>Saved as <span className="font-mono">{changes.phone_number}</span>.</> : "Saved as 234…, e.g. 08012345678 becomes 2348012345678.",
      )}
      <label className="flex items-start gap-2 text-body-sm">
        <input type="checkbox" className="mt-0.5" checked={clearDevice} onChange={(e) => setClearDevice(e.target.checked)} />
        <span>
          <b>Forget the push device</b> <span className="text-outline">Use this when the customer changed phones and gets no notifications.</span>
        </span>
      </label>
    </ReasonModal>
  );
}

function LockModal({ userId, onClose, onDone }: { userId: number | string; onClose: () => void; onDone: (text: string) => void }) {
  const [locked, setLocked] = useState(true);
  return (
    <ReasonModal
      title="Outgoing money"
      button={locked ? "Lock" : "Unlock"}
      danger={locked}
      effect={
        locked ? (
          <p>Stops the customer sending money out of their account. A staff lock stays until staff remove it. Money can still come in.</p>
        ) : (
          <p>Lets the customer send money again. If they are over their tier&apos;s balance limit this is refused, because they would be locked again; upgrade their tier instead.</p>
        )
      }
      failure={(err) =>
        err instanceof ApiError && err.status === 409
          ? err.message || "The customer is over their tier's balance limit. Upgrade the tier instead of unlocking."
          : writeError(err, `Couldn't ${locked ? "lock" : "unlock"} the account`)
      }
      onSubmit={async (reason) => (await setOutboundLock(userId, locked, reason)).message || (locked ? "Outgoing money locked" : "Outgoing money unlocked")}
      onClose={onClose}
      onDone={onDone}
    >
      <div className="flex gap-4 text-body-sm">
        <label className="flex items-center gap-2">
          <input type="radio" name="lock" checked={locked} onChange={() => setLocked(true)} /> Lock
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="lock" checked={!locked} onChange={() => setLocked(false)} /> Unlock
        </label>
      </div>
    </ReasonModal>
  );
}

