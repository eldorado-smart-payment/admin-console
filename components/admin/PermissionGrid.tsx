"use client";

/**
 * Every permission in the catalogue, grouped by app, in the style of GitHub's
 * fine-grained token permissions: one row per resource (model) with an access
 * level, plus one row per special permission (e.g. "adjust provider wallet").
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { inputCls } from "@/components/ui/kit";
import { labelize } from "@/lib/format";
import type { Permission } from "@/lib/staffApi";

const ACTIONS = ["view", "add", "change", "delete"] as const;
type Action = (typeof ACTIONS)[number];
const ACTION_LABEL: Record<Action, string> = { view: "View", add: "Add", change: "Change", delete: "Delete" };

/** Friendly names and order for the apps people actually grant. */
const APP_INFO: Record<string, { label: string; description: string }> = {
  finance_audit: { label: "Finance audit", description: "Reports, journal, settlements, exceptions, fee schedules, wallet adjustments and the bill payment audit. The bill audit permissions cover only finance-audit/bills/." },
  staff: { label: "Admin users", description: "Staff profiles: inviting, editing and suspending admin users." },
  auth: { label: "Roles & users", description: "Roles (groups), the permission catalogue and user accounts." },
  accounts: { label: "Customer accounts", description: "Customer users and their account records." },
  transaction: { label: "Transactions", description: "Transfers, banks, disputes, refunds and payment links." },
  bill_payment: { label: "Bill payments", description: "Airtime, data, electricity and other bill payments." },
  kyc: { label: "KYC & compliance", description: "Customer identity verification and tier upgrades." },
  cards: { label: "Cards", description: "Card funding and card records." },
  business: { label: "Business", description: "Business accounts." },
  invoice: { label: "Invoices", description: "Invoices and invoice payments." },
  webhooks: { label: "Webhooks", description: "Incoming provider webhook records." },
  contacts: { label: "Contacts", description: "Saved beneficiaries and contacts." },
  misc: { label: "Audit log & misc", description: "The staff audit log and miscellaneous records." },
  config: { label: "Configuration", description: "Dashboard-editable settings (fees, limits, email, messaging, provider URLs) and the provider status page." },
};
const APP_ORDER = Object.keys(APP_INFO);

/** Framework tables nobody normally grants; listed last, in their own group. */
const INTERNAL_APPS = new Set(["admin", "contenttypes", "sessions", "authtoken", "token_blacklist", "django_json_widget"]);

type Resource = { key: string; label: string; perms: Partial<Record<Action, Permission>> };
type AppGroup = { app: string; label: string; description: string; internal: boolean; resources: Resource[]; special: Permission[]; all: Permission[] };

const resourceName = (p: Permission) => p.name.replace(/^Can (view|add|change|delete) /i, "");
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function buildGroups(permissions: Permission[]): AppGroup[] {
  const byApp = new Map<string, AppGroup>();
  for (const p of permissions) {
    let g = byApp.get(p.app_label);
    if (!g) {
      const info = APP_INFO[p.app_label];
      g = {
        app: p.app_label,
        label: info?.label ?? labelize(p.app_label),
        description: info?.description ?? "",
        internal: INTERNAL_APPS.has(p.app_label),
        resources: [],
        special: [],
        all: [],
      };
      byApp.set(p.app_label, g);
    }
    g.all.push(p);
    const action = ACTIONS.find((a) => p.codename === `${a}_${p.model}`);
    if (!action) {
      g.special.push(p);
      continue;
    }
    let r = g.resources.find((x) => x.key === p.model);
    if (!r) {
      r = { key: p.model, label: sentence(resourceName(p)), perms: {} };
      g.resources.push(r);
    }
    r.perms[action] = p;
  }
  const rank = (g: AppGroup) => (g.internal ? 1000 : APP_ORDER.includes(g.app) ? APP_ORDER.indexOf(g.app) : 500);
  const groups = [...byApp.values()];
  for (const g of groups) g.resources.sort((a, b) => a.label.localeCompare(b.label));
  return groups.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
}

/** Access levels offered for a resource, limited to the actions it actually has. */
function levelsFor(r: Resource) {
  const has = (a: Action) => Boolean(r.perms[a]);
  const pick = (acts: Action[]) => acts.filter(has);
  const levels: { value: string; label: string; actions: Action[] }[] = [{ value: "none", label: "No access", actions: [] }];
  const candidates = [
    { value: "read", label: "Read-only", actions: pick(["view"]) },
    { value: "write", label: "Read and write", actions: pick(["view", "add", "change"]) },
    { value: "full", label: "Full access (incl. delete)", actions: pick(["view", "add", "change", "delete"]) },
  ];
  for (const c of candidates) {
    if (c.actions.length && !levels.some((l) => l.actions.join() === c.actions.join())) levels.push(c);
  }
  return levels;
}

export function PermissionGrid({ permissions, selected, onChange, inherited = {}, disabled }: {
  permissions: Permission[];
  /** Directly granted permissions, as "app_label.codename". */
  selected: string[];
  onChange: (next: string[]) => void;
  /** Permissions already granted through roles: permission → role names. Shown, not editable. */
  inherited?: Record<string, string[]>;
  disabled?: boolean;
}) {
  const groups = useMemo(() => buildGroups(permissions), [permissions]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [custom, setCustom] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [showInternal, setShowInternal] = useState(false);

  const sel = new Set(selected);
  const q = query.trim().toLowerCase();
  const matches = (p: Permission) =>
    !q || [p.permission, p.name, p.model, p.app_label].some((s) => s.toLowerCase().includes(q));

  const setMany = (perms: Permission[], on: boolean) => {
    const next = new Set(sel);
    for (const p of perms) {
      if (on) next.add(p.permission);
      else next.delete(p.permission);
    }
    onChange([...next]);
  };
  const toggleSet = (setter: typeof setOpen, key: string) =>
    setter((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  const visible = groups.filter((g) => (showInternal || !g.internal || q) && g.all.some(matches));
  const internalCount = groups.filter((g) => g.internal).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <input
            className={`${inputCls} pr-7`}
            placeholder="Filter permissions, e.g. wallet, bank, adminuser"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Icon name="search" className="absolute right-2 top-1/2 -translate-y-1/2 text-sm text-outline" />
        </div>
        <button type="button" className="text-secondary font-bold text-label-md hover:underline" onClick={() => setOpen(new Set(groups.map((g) => g.app)))}>
          Expand all
        </button>
        <button type="button" className="text-secondary font-bold text-label-md hover:underline" onClick={() => setOpen(new Set())}>
          Collapse all
        </button>
      </div>

      {visible.length === 0 && <p className="text-body-sm text-outline py-4 text-center">No permissions match “{query}”.</p>}

      {visible.map((g) => {
        const isOpen = open.has(g.app) || Boolean(q);
        const count = g.all.filter((p) => sel.has(p.permission)).length;
        const viaRole = g.all.filter((p) => !sel.has(p.permission) && inherited[p.permission]).length;
        const resources = g.resources.filter((r) => Object.values(r.perms).some((p) => p && matches(p)));
        const special = g.special.filter(matches);
        return (
          <section key={g.app} className="border border-outline-variant rounded-lg overflow-hidden bg-white">
            <button
              type="button"
              className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-surface-container-low"
              onClick={() => toggleSet(setOpen, g.app)}
              aria-expanded={isOpen}
            >
              <Icon name={isOpen ? "expand_more" : "chevron_right"} className="text-outline" />
              <span className="flex-1 min-w-0">
                <span className="block font-bold text-primary">
                  {g.label} <span className="font-mono font-normal text-[11px] text-outline">{g.app}</span>
                </span>
                {g.description && <span className="block text-[12px] text-on-surface-variant">{g.description}</span>}
              </span>
              <span className="text-[12px] text-on-surface-variant whitespace-nowrap">
                {count > 0 ? <b className="text-secondary">{count} selected</b> : "None selected"}
                {viaRole > 0 && <span className="block text-[11px] text-outline">+{viaRole} via roles</span>}
              </span>
            </button>

            {isOpen && (
              <div className="border-t border-outline-variant divide-y divide-outline-variant">
                {resources.map((r) => {
                  const levels = levelsFor(r);
                  const direct = ACTIONS.filter((a) => r.perms[a] && sel.has(r.perms[a]!.permission));
                  const preset = levels.find((l) => l.actions.join() === direct.join());
                  const rowKey = `${g.app}.${r.key}`;
                  const isCustom = custom.has(rowKey) || !preset;
                  const fromRoles = ACTIONS.filter((a) => r.perms[a] && !sel.has(r.perms[a]!.permission) && inherited[r.perms[a]!.permission]);
                  return (
                    <div key={r.key} className="px-4 py-3 pl-12">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex-1 min-w-[200px]">
                          <p className="text-body-sm font-bold text-on-surface">{r.label}</p>
                          <p className="text-[11px] text-outline">
                            {ACTIONS.filter((a) => r.perms[a]).map((a) => ACTION_LABEL[a]).join(" · ")}
                          </p>
                        </div>
                        <select
                          aria-label={`Access to ${r.label}`}
                          className={`${inputCls} w-56`}
                          disabled={disabled}
                          value={isCustom ? "custom" : preset!.value}
                          onChange={(e) => {
                            const v = e.target.value;
                            if (v === "custom") {
                              setCustom((s) => new Set(s).add(rowKey));
                              return;
                            }
                            setCustom((s) => {
                              const n = new Set(s);
                              n.delete(rowKey);
                              return n;
                            });
                            const level = levels.find((l) => l.value === v)!;
                            const all = ACTIONS.map((a) => r.perms[a]).filter(Boolean) as Permission[];
                            const next = new Set(sel);
                            for (const p of all) next.delete(p.permission);
                            for (const a of level.actions) next.add(r.perms[a]!.permission);
                            onChange([...next]);
                          }}
                        >
                          {levels.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                          <option value="custom">Custom…</option>
                        </select>
                      </div>
                      {isCustom && (
                        <div className="flex flex-wrap gap-4 mt-2">
                          {ACTIONS.filter((a) => r.perms[a]).map((a) => {
                            const p = r.perms[a]!;
                            const via = !sel.has(p.permission) ? inherited[p.permission] : undefined;
                            return (
                              <label key={a} className="flex items-center gap-1.5 text-body-sm" title={p.permission}>
                                <input
                                  type="checkbox"
                                  disabled={disabled}
                                  checked={sel.has(p.permission)}
                                  onChange={(e) => setMany([p], e.target.checked)}
                                />
                                {ACTION_LABEL[a]}
                                {via && <span className="text-[10px] text-outline">(via role)</span>}
                              </label>
                            );
                          })}
                        </div>
                      )}
                      {fromRoles.length > 0 && (
                        <p className="text-[11px] text-outline mt-1">
                          Already granted by role: {fromRoles.map((a) => `${ACTION_LABEL[a]} (${inherited[r.perms[a]!.permission].join(", ")})`).join(" · ")}
                        </p>
                      )}
                    </div>
                  );
                })}

                {special.map((p) => {
                  const via = !sel.has(p.permission) ? inherited[p.permission] : undefined;
                  return (
                    <div key={p.id} className="px-4 py-3 pl-12 flex flex-wrap items-center gap-3 bg-surface-container-lowest">
                      <div className="flex-1 min-w-[200px]">
                        <p className="text-body-sm font-bold text-on-surface">{sentence(p.name.replace(/^Can /, ""))}</p>
                        <p className="text-[11px] text-outline font-mono">{p.permission}</p>
                        {via && <p className="text-[11px] text-outline">Already granted by role: {via.join(", ")}</p>}
                      </div>
                      <select
                        aria-label={p.name}
                        className={`${inputCls} w-56`}
                        disabled={disabled}
                        value={sel.has(p.permission) ? "on" : "off"}
                        onChange={(e) => setMany([p], e.target.value === "on")}
                      >
                        <option value="off">No access</option>
                        <option value="on">Granted</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      {!q && internalCount > 0 && (
        <button type="button" className="text-secondary font-bold text-label-md hover:underline" onClick={() => setShowInternal((v) => !v)}>
          {showInternal ? "Hide" : "Show"} framework internals ({internalCount} apps: sessions, tokens, content types…)
        </button>
      )}
    </div>
  );
}
