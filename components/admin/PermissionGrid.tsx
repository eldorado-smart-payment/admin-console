"use client";

/**
 * Every permission in the catalogue as checkboxes, grouped by app.
 *
 * Each app is a section with one row per resource (model) and a column per
 * action (View, Add, Change, Delete), plus its special permissions (e.g.
 * "credit or debit customer wallets"). Shortcuts make it quick to choose:
 * tick a whole app, a whole row, a whole column, or "View everything".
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
const APP_INFO: Record<string, { label: string; description: string; icon: string }> = {
  finance_audit: { label: "Finance audit", icon: "query_stats", description: "Reports, hubs, journal, settlements, exceptions, fee schedules, wallet adjustments and the bill payment audit." },
  staff: { label: "Admin users", icon: "badge", description: "Staff profiles: inviting, editing and suspending admin users." },
  auth: { label: "Roles & users", icon: "admin_panel_settings", description: "Roles (groups), the permission catalogue and user accounts." },
  accounts: { label: "Customer accounts", icon: "group", description: "Customer users, their account records, the cashback ledger (Cashback Hub) and account migration (view, migrate one customer, bulk runs)." },
  transaction: { label: "Transactions", icon: "receipt_long", description: "Transfers, banks, disputes, refunds and payment links." },
  bulk_transfer: { label: "Bulk transfers", icon: "groups", description: "Customers' transfer groups and bulk transfer runs (Bulk Transfer Hub)." },
  bill_payment: { label: "Bill payments", icon: "payments", description: "Airtime, data, electricity and other bill payments." },
  kyc: { label: "KYC & tiers", icon: "verified_user", description: "Customer identity verification, tier upgrades and account tiers." },
  cards: { label: "Cards", icon: "credit_card", description: "Virtual cards (freeze, block), cardholders, card products, pricing settings and card payments." },
  business: { label: "Business & payment links", icon: "store", description: "Business accounts and customers' payment links (view, switch off or on, restore, delete)." },
  invoice: { label: "Invoices", icon: "request_quote", description: "Customers' invoices and invoice payments (view, switch off or on, restore, delete)." },
  webhooks: { label: "Webhooks", icon: "webhook", description: "Incoming provider webhook records." },
  contacts: { label: "Contacts", icon: "contacts", description: "Saved beneficiaries and contacts." },
  ads: { label: "Ads banners", icon: "view_carousel", description: "Banner categories and the promotional banners shown in the app." },
  misc: { label: "Notifications & audit log", icon: "campaign", description: "Email broadcasts, notifications and the staff audit log." },
  config: { label: "Configuration", icon: "tune", description: "Dashboard-editable settings and the provider status page." },
};
const APP_ORDER = Object.keys(APP_INFO);

/** Framework tables nobody normally grants; hidden unless asked for. */
const INTERNAL_APPS = new Set(["admin", "contenttypes", "sessions", "authtoken", "token_blacklist", "django_json_widget"]);

type Resource = { key: string; label: string; perms: Partial<Record<Action, Permission>> };
type AppGroup = {
  app: string;
  label: string;
  description: string;
  icon: string;
  internal: boolean;
  resources: Resource[];
  special: Permission[];
  all: Permission[];
};

const resourceName = (p: Permission) => p.name.replace(/^Can (view|add|change|delete) /i, "");
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function buildGroups(permissions: Permission[]): AppGroup[] {
  const byApp = new Map<string, AppGroup>();
  for (const p of permissions) {
    let g = byApp.get(p.app_label);
    if (!g) {
      const info = APP_INFO[p.app_label];
      g = {
        app: p.app_label,
        label: info?.label ?? labelize(p.app_label),
        description: info?.description ?? "",
        icon: info?.icon ?? "folder",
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
  for (const g of groups) {
    g.resources.sort((a, b) => a.label.localeCompare(b.label));
    g.special.sort((a, b) => a.name.localeCompare(b.name));
  }
  return groups.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
}

/** A checkbox that can also show "some selected". */
function Check({ checked, indeterminate, label, disabled, onChange, className = "" }: {
  checked: boolean;
  indeterminate?: boolean;
  label: string;
  disabled?: boolean;
  onChange: (on: boolean) => void;
  className?: string;
}) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      title={label}
      className={`w-4 h-4 accent-primary cursor-pointer disabled:cursor-not-allowed ${className}`}
      checked={checked}
      disabled={disabled}
      ref={(el) => {
        if (el) el.indeterminate = Boolean(indeterminate) && !checked;
      }}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

export function PermissionGrid({ permissions, selected, onChange, inherited = {}, disabled }: {
  permissions: Permission[];
  /** Directly granted permissions, as "app_label.codename". */
  selected: string[];
  onChange: (next: string[]) => void;
  /** Permissions already granted through roles: permission → role names. Shown ticked, not editable here. */
  inherited?: Record<string, string[]>;
  disabled?: boolean;
}) {
  const groups = useMemo(() => buildGroups(permissions), [permissions]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [showInternal, setShowInternal] = useState(false);

  const sel = new Set(selected);
  const q = query.trim().toLowerCase();
  const matches = (p: Permission) =>
    !q || [p.permission, p.name, p.model, p.app_label, APP_INFO[p.app_label]?.label ?? ""].some((s) => s.toLowerCase().includes(q));

  const setMany = (perms: Permission[], on: boolean) => {
    const next = new Set(sel);
    for (const p of perms) {
      if (on) next.add(p.permission);
      else next.delete(p.permission);
    }
    onChange([...next]);
  };
  /** Ticked when every editable one is selected; "some" when only part is. */
  const state = (perms: Permission[]) => {
    const n = perms.filter((p) => sel.has(p.permission)).length;
    return { all: perms.length > 0 && n === perms.length, some: n > 0, n };
  };
  const toggleOpen = (app: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(app)) n.delete(app);
      else n.add(app);
      return n;
    });

  const business = groups.filter((g) => !g.internal);
  const visible = groups.filter((g) => (showInternal || !g.internal || q) && g.all.some(matches));
  const internalCount = groups.length - business.length;
  const allViews = business.flatMap((g) => g.resources.map((r) => r.perms.view).filter(Boolean) as Permission[]);
  const views = state(allViews);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <div className="relative flex-1 min-w-full sm:min-w-60">
          <input
            className={`${inputCls} pr-7`}
            placeholder="Filter, e.g. wallet, bank, broadcast"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Filter permissions"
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

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2 rounded-lg bg-surface-container-low text-body-sm">
        <span className="text-[10px] font-bold text-outline uppercase">Quick picks</span>
        <label className="flex items-center gap-2">
          <Check checked={views.all} indeterminate={views.some} label="View everything" disabled={disabled} onChange={(on) => setMany(allViews, on)} />
          View everything (read-only)
        </label>
        <button type="button" className="text-error font-bold text-label-md hover:underline disabled:opacity-50" disabled={disabled || sel.size === 0} onClick={() => onChange([])}>
          Clear all
        </button>
        <span className="ml-auto text-[12px] text-on-surface-variant">
          <b className="text-primary">{sel.size}</b> selected
        </span>
      </div>

      {visible.length === 0 && <p className="text-body-sm text-outline py-4 text-center">No permissions match “{query}”.</p>}

      {visible.map((g) => {
        const isOpen = open.has(g.app) || Boolean(q);
        const appState = state(g.all);
        const viaRole = g.all.filter((p) => !sel.has(p.permission) && inherited[p.permission]).length;
        const resources = g.resources.filter((r) => Object.values(r.perms).some((p) => p && matches(p)));
        const special = g.special.filter(matches);
        const actions = ACTIONS.filter((a) => g.resources.some((r) => r.perms[a]));
        const column = (a: Action) => resources.map((r) => r.perms[a]).filter(Boolean) as Permission[];

        return (
          <section key={g.app} className="border border-outline-variant rounded-lg overflow-hidden bg-white">
            <div className="flex items-center gap-3 px-3 sm:px-4 py-3 hover:bg-surface-container-low">
              <Check
                checked={appState.all}
                indeterminate={appState.some}
                label={`Select all in ${g.label}`}
                disabled={disabled}
                onChange={(on) => setMany(g.all, on)}
              />
              <button type="button" className="flex-1 min-w-0 flex items-center gap-3 text-left" onClick={() => toggleOpen(g.app)} aria-expanded={isOpen}>
                <Icon name={g.icon} className="text-outline hidden sm:block" />
                <span className="flex-1 min-w-0">
                  <span className="block font-bold text-primary">
                    {g.label} <span className="font-mono font-normal text-[11px] text-outline">{g.app}</span>
                  </span>
                  {g.description && <span className="block text-[12px] text-on-surface-variant">{g.description}</span>}
                </span>
                <span className="text-[12px] text-on-surface-variant whitespace-nowrap text-right">
                  {appState.n > 0 ? <b className="text-secondary">{appState.n}/{g.all.length}</b> : `0/${g.all.length}`}
                  {viaRole > 0 && <span className="block text-[11px] text-outline">+{viaRole} via roles</span>}
                </span>
                <Icon name={isOpen ? "expand_less" : "expand_more"} className="text-outline" />
              </button>
            </div>

            {isOpen && (
              <div className="border-t border-outline-variant">
                {resources.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-body-sm">
                      <thead>
                        <tr className="bg-surface-container-low text-[11px] uppercase tracking-wider text-outline">
                          <th className="text-left font-bold px-3 sm:px-4 py-2">Resource</th>
                          {actions.map((a) => {
                            const col = state(column(a));
                            return (
                              <th key={a} className="font-bold px-2 py-2 w-16 sm:w-20">
                                <label className="flex flex-col items-center gap-1 cursor-pointer">
                                  {ACTION_LABEL[a]}
                                  <Check
                                    checked={col.all}
                                    indeterminate={col.some}
                                    label={`${ACTION_LABEL[a]} on every ${g.label} resource`}
                                    disabled={disabled}
                                    onChange={(on) => setMany(column(a), on)}
                                  />
                                </label>
                              </th>
                            );
                          })}
                          <th className="font-bold px-2 py-2 w-16 sm:w-20">All</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant">
                        {resources.map((r) => {
                          const rowPerms = ACTIONS.map((a) => r.perms[a]).filter(Boolean) as Permission[];
                          const row = state(rowPerms);
                          return (
                            <tr key={r.key} className="hover:bg-[#f0f4ff]">
                              <td className="px-3 sm:px-4 py-2">
                                <p className="font-bold text-on-surface">{r.label}</p>
                                <p className="text-[11px] text-outline font-mono">{r.key}</p>
                              </td>
                              {actions.map((a) => {
                                const p = r.perms[a];
                                if (!p) return <td key={a} className="text-center text-outline">—</td>;
                                const via = !sel.has(p.permission) ? inherited[p.permission] : undefined;
                                return (
                                  <td key={a} className="text-center px-2 py-2">
                                    {via ? (
                                      <span title={`Granted by role: ${via.join(", ")}`} className="inline-flex flex-col items-center">
                                        <Check checked label={`${ACTION_LABEL[a]} ${r.label} (granted by role)`} disabled onChange={() => {}} className="opacity-50" />
                                        <span className="text-[9px] text-outline leading-none mt-0.5">role</span>
                                      </span>
                                    ) : (
                                      <Check
                                        checked={sel.has(p.permission)}
                                        label={`${ACTION_LABEL[a]} ${r.label}`}
                                        disabled={disabled}
                                        onChange={(on) => setMany([p], on)}
                                      />
                                    )}
                                  </td>
                                );
                              })}
                              <td className="text-center px-2 py-2">
                                <Check
                                  checked={row.all}
                                  indeterminate={row.some}
                                  label={`All actions on ${r.label}`}
                                  disabled={disabled}
                                  onChange={(on) => setMany(rowPerms, on)}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {special.length > 0 && (
                  <div className="px-3 sm:px-4 py-3 bg-surface-container-lowest border-t border-outline-variant">
                    <p className="text-[10px] font-bold text-outline uppercase mb-2">Special permissions</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
                      {special.map((p) => {
                        const via = !sel.has(p.permission) ? inherited[p.permission] : undefined;
                        return (
                          <label key={p.id} className="flex items-start gap-2 cursor-pointer" title={p.permission}>
                            <Check
                              checked={sel.has(p.permission) || Boolean(via)}
                              label={p.name}
                              disabled={disabled || Boolean(via)}
                              onChange={(on) => setMany([p], on)}
                              className={`mt-0.5 ${via ? "opacity-50" : ""}`}
                            />
                            <span className="min-w-0">
                              <span className="block text-body-sm text-on-surface">{sentence(p.name.replace(/^Can /, ""))}</span>
                              <span className="block text-[11px] text-outline font-mono break-all">
                                {p.permission}
                                {via && <> · granted by role: {via.join(", ")}</>}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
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
