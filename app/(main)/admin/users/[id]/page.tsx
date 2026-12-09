"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { AdminStatusTag, adminName } from "@/components/admin/adminStatus";
import { PermissionGrid } from "@/components/admin/PermissionGrid";
import { PermissionChips } from "@/components/admin/PermissionPicker";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DetailGrid, Field, Loading, NoticeBar, PageHeader, Panel, btnDanger, btnPrimary, btnSecondary, inputCls,
  type Notice,
} from "@/components/ui/kit";
import { errorMessage, formatDateTime, labelize } from "@/lib/format";
import {
  ADMIN_ROLES, DEPARTMENTS, getAdminUser, listAllPermissions, listRoles, resendInvite, setAdminPermissions, setAdminRoles,
  updateAdminUser, type AdminUser, type UpdateAdminPayload,
} from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

export default function AdminUserDetailPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const { data: user, setData: setUser, loading, error } = useApi(() => getAdminUser(id), `admin:${id}`);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState<string | null>(null);

  /** Run a mutation that returns the updated admin user; show its message or error. */
  const run = async (label: string, fn: () => Promise<{ message: string; data?: AdminUser }>) => {
    setBusy(label);
    setNotice(null);
    try {
      const res = await fn();
      if (res.data) setUser(res.data);
      setNotice({ tone: "success", text: res.message || "Saved" });
      return true;
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
      return false;
    } finally {
      setBusy(null);
    }
  };

  if (loading && !user) return <Loading label="Loading admin user..." />;
  if (error && !user) return <Alert tone="error">{error}</Alert>;
  if (!user) return null;

  const profile = user.profile;
  const patch = (label: string, body: UpdateAdminPayload, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    return run(label, () => updateAdminUser(user.id, body));
  };

  return (
    <>
      <PageHeader
        crumbs={["Admin console", "Admin users", adminName(user)]}
        title={
          <span className="flex items-center gap-3">
            {adminName(user)} <AdminStatusTag user={user} />
          </span>
        }
        description={user.email}
        actions={
          <Link href="/admin" className={btnSecondary}>
            <Icon name="arrow_back" className="text-[16px]" /> All admins
          </Link>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {user.is_superuser && (
        <Alert tone="info">This is the superadmin. Only the superadmin can change this account.</Alert>
      )}

      <Panel
        title="Account"
        actions={
          <>
            {user.invitation_pending && user.is_active && (
              <button className={btnSecondary} disabled={busy !== null} onClick={() => run("invite", () => resendInvite(user.id))}>
                <Icon name="forward_to_inbox" className="text-[16px]" />
                {busy === "invite" ? "Sending…" : "Resend invitation"}
              </button>
            )}
            {profile && (
              <button
                className={btnSecondary}
                disabled={busy !== null}
                onClick={() => patch("leave", { is_on_leave: !profile.is_on_leave })}
              >
                {profile.is_on_leave ? "Mark back from leave" : "Mark on leave"}
              </button>
            )}
            {profile && (
              <button
                className={profile.is_suspended ? btnSecondary : btnDanger}
                disabled={busy !== null}
                onClick={() =>
                  profile.is_suspended
                    ? patch("suspend", { is_suspended: false })
                    : patch("suspend", { is_suspended: true }, `Suspend ${user.email}? They will be blocked from signing in and from every permission-protected endpoint.`)
                }
              >
                {profile.is_suspended ? "Lift suspension" : "Suspend"}
              </button>
            )}
            <button
              className={user.is_active ? btnDanger : btnSecondary}
              disabled={busy !== null}
              onClick={() =>
                user.is_active
                  ? patch("active", { is_active: false }, `Deactivate ${user.email}? They will no longer be able to sign in or call the API.`)
                  : patch("active", { is_active: true })
              }
            >
              {user.is_active ? "Deactivate" : "Reactivate"}
            </button>
          </>
        }
      >
        <DetailGrid
          items={[
            { label: "Username", value: user.username },
            { label: "Phone", value: user.phone_number || "—" },
            { label: "Invitation", value: user.invitation_pending ? "Pending (no password set)" : "Accepted" },
            { label: "Last login", value: formatDateTime(user.last_login) },
            { label: "Joined", value: formatDateTime(user.date_joined) },
            { label: "Profile updated", value: formatDateTime(profile?.updated_at) },
          ]}
        />
        {!profile && !user.is_superuser && (
          <div className="px-4 pb-4">
            <Alert tone="warning">This staff account has no admin profile, so every permission-protected endpoint returns 403 for it.</Alert>
          </div>
        )}
      </Panel>

      <ProfileForm user={user} busy={busy !== null} onSave={(body) => patch("profile", body)} />

      <RolesPanel user={user} busy={busy !== null} onSave={(ids) => run("roles", () => setAdminRoles(user.id, ids, "set"))} />
      <DirectPermissionsPanel
        user={user}
        busy={busy !== null}
        onSave={(perms) => run("perm", () => setAdminPermissions(user.id, perms, "set"))}
      />

      <Panel title="Effective permissions">
        <div className="p-4 space-y-2">
          <p className="text-body-sm text-on-surface-variant">Direct permissions plus everything granted by their roles.</p>
          <PermissionChips permissions={user.effective_permissions ?? []} />
        </div>
      </Panel>
    </>
  );
}

function ProfileForm({ user, busy, onSave }: {
  user: AdminUser;
  busy: boolean;
  onSave: (body: UpdateAdminPayload) => Promise<boolean> | undefined;
}) {
  const initial = () => ({
    first_name: user.first_name ?? "",
    last_name: user.last_name ?? "",
    phone_number: user.phone_number ?? "",
    role: user.profile?.role ?? "",
    label: user.profile?.label ?? "",
    departments: user.profile?.departments ?? [],
  });
  const [form, setForm] = useState(initial);
  // Re-sync when the server copy changes (e.g. after another action on this page).
  const [syncedUser, setSyncedUser] = useState(user);
  if (user !== syncedUser) {
    setSyncedUser(user);
    setForm(initial());
  }

  const init = initial();
  const changed: UpdateAdminPayload = {};
  if (form.first_name !== init.first_name) changed.first_name = form.first_name.trim();
  if (form.last_name !== init.last_name) changed.last_name = form.last_name.trim();
  if (form.phone_number !== init.phone_number) changed.phone_number = form.phone_number.trim();
  if (form.role !== init.role) changed.role = form.role || null;
  if (form.label !== init.label) changed.label = form.label;
  if ([...form.departments].sort().join() !== [...init.departments].sort().join()) changed.departments = form.departments;
  const dirty = Object.keys(changed).length > 0;

  const set = (key: "first_name" | "last_name" | "phone_number" | "role" | "label") =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <Panel
      title="Profile"
      actions={
        <>
          <button className={btnSecondary} disabled={!dirty || busy} onClick={() => setForm(initial())}>Discard</button>
          <button className={btnPrimary} disabled={!dirty || busy} onClick={() => onSave(changed)}>Save profile</button>
        </>
      }
    >
      <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <Field label="First name"><input className={inputCls} value={form.first_name} onChange={set("first_name")} /></Field>
        <Field label="Last name"><input className={inputCls} value={form.last_name} onChange={set("last_name")} /></Field>
        <Field label="Phone number"><input className={inputCls} value={form.phone_number} onChange={set("phone_number")} /></Field>
        <Field label="Profile role">
          <select className={inputCls} value={form.role} onChange={set("role")}>
            <option value="">None</option>
            {ADMIN_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </Field>
        <Field label="Label" className="lg:col-span-2"><input className={inputCls} value={form.label} onChange={set("label")} /></Field>
        <Field label="Departments" className="sm:col-span-2 lg:col-span-3">
          <div className="flex flex-wrap gap-3">
            {DEPARTMENTS.map((d) => (
              <label key={d} className="flex items-center gap-1.5 text-body-sm">
                <input
                  type="checkbox"
                  checked={form.departments.includes(d)}
                  onChange={() =>
                    setForm((f) => ({
                      ...f,
                      departments: f.departments.includes(d) ? f.departments.filter((x) => x !== d) : [...f.departments, d],
                    }))
                  }
                />
                {labelize(d)}
              </label>
            ))}
          </div>
        </Field>
      </div>
    </Panel>
  );
}

function RolesPanel({ user, busy, onSave }: { user: AdminUser; busy: boolean; onSave: (ids: number[]) => void }) {
  const roles = useApi(() => listRoles({ page_size: 100 }), "roles:all");
  const current = user.roles.map((r) => r.id);
  const [selected, setSelected] = useState<number[]>(current);
  const [syncedUser, setSyncedUser] = useState(user);
  if (user !== syncedUser) {
    setSyncedUser(user);
    setSelected(current);
  }
  const dirty = [...selected].sort().join() !== [...current].sort().join();

  return (
    <Panel
      title="Roles"
      actions={<button className={btnPrimary} disabled={!dirty || busy} onClick={() => onSave(selected)}>Save roles</button>}
    >
      <div className="p-4 space-y-2">
        <p className="text-body-sm text-on-surface-variant">
          Saving replaces this user&apos;s roles. You must hold every permission of the roles you add and the roles you remove.
        </p>
        {roles.error ? (
          <Alert tone="error">{roles.error}</Alert>
        ) : roles.loading ? (
          <p className="text-[12px] text-outline">Loading roles…</p>
        ) : (roles.data?.data ?? []).length === 0 ? (
          <p className="text-[12px] text-outline">No roles defined yet. <Link className="text-secondary font-bold" href="/admin/roles">Create one</Link>.</p>
        ) : (
          (roles.data?.data ?? []).map((r) => (
            <label key={r.id} className="flex items-start gap-2 text-body-sm py-1">
              <input
                type="checkbox"
                className="mt-1"
                checked={selected.includes(r.id)}
                disabled={busy}
                onChange={() => setSelected((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))}
              />
              <span>
                <span className="font-bold text-primary">{r.name}</span>
                <span className="block text-[11px] text-outline font-mono">{r.permission_list.join(", ") || "No permissions"}</span>
              </span>
            </label>
          ))
        )}
      </div>
    </Panel>
  );
}

/** Direct permissions as a categorized checkbox grid; saving replaces the whole list (mode "set"). */
function DirectPermissionsPanel({ user, busy, onSave }: {
  user: AdminUser;
  busy: boolean;
  onSave: (permissions: string[]) => Promise<boolean>;
}) {
  const catalogue = useApi(listAllPermissions, "permissions:all");
  const roles = useApi(() => listRoles({ page_size: 100 }), "roles:all");
  const [selected, setSelected] = useState<string[]>(user.permissions);
  const [syncedUser, setSyncedUser] = useState(user);
  if (user !== syncedUser) {
    setSyncedUser(user);
    setSelected(user.permissions);
  }

  // Permissions this user already has through their roles: permission → role names.
  const inherited = useMemo(() => {
    const map: Record<string, string[]> = {};
    const mine = new Set(user.roles.map((r) => r.id));
    for (const role of roles.data?.data ?? []) {
      if (!mine.has(role.id)) continue;
      for (const p of role.permission_list) (map[p] ??= []).push(role.name);
    }
    return map;
  }, [roles.data, user.roles]);

  const before = new Set(user.permissions);
  const after = new Set(selected);
  const added = selected.filter((p) => !before.has(p));
  const removed = user.permissions.filter((p) => !after.has(p));
  const dirty = added.length > 0 || removed.length > 0;

  return (
    <Panel
      title="Direct permissions"
      actions={
        <>
          {dirty && (
            <span className="text-[12px] text-on-surface-variant self-center">
              {added.length > 0 && <b className="text-green-700">+{added.length}</b>}
              {added.length > 0 && removed.length > 0 && " · "}
              {removed.length > 0 && <b className="text-error">−{removed.length}</b>}
            </span>
          )}
          <button className={btnSecondary} disabled={!dirty || busy} onClick={() => setSelected(user.permissions)}>Discard</button>
          <button className={btnPrimary} disabled={!dirty || busy} onClick={() => onSave(selected)}>Save permissions</button>
        </>
      }
    >
      <div className="p-3 sm:p-4 space-y-3">
        <p className="text-body-sm text-on-surface-variant">
          Tick what this user may do, on top of their roles. Greyed ticks come from a role; change the role to remove them.
          You can only grant or remove permissions you hold yourself.
        </p>
        {catalogue.error ? (
          <Alert tone="error">{catalogue.error}</Alert>
        ) : !catalogue.data ? (
          <Loading label="Loading the permission catalogue..." />
        ) : (
          <PermissionGrid permissions={catalogue.data} selected={selected} onChange={setSelected} inherited={inherited} disabled={busy} />
        )}
      </div>
    </Panel>
  );
}
