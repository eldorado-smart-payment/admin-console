"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PermissionChips } from "@/components/admin/PermissionPicker";
import { PermissionGrid } from "@/components/admin/PermissionGrid";
import { Icon } from "@/components/ui/Icon";
import { Alert, Field, Loading, PageHeader, Panel, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { errorMessage, labelize } from "@/lib/format";
import {
  ADMIN_ROLES, DEPARTMENTS, inviteAdminUser, listAllPermissions, listRoles, type AdminUser,
} from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

const EMPTY = { email: "", first_name: "", last_name: "", phone_number: "", role: "", label: "" };

/** POST /staff/admin/ — invite an admin user (§4.4). */
export default function InviteAdminPage() {
  const [form, setForm] = useState(EMPTY);
  const [departments, setDepartments] = useState<string[]>([]);
  const [roleIds, setRoleIds] = useState<number[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invited, setInvited] = useState<{ user: AdminUser; message: string } | null>(null);

  const roles = useApi(() => listRoles({ page_size: 100 }), "roles:all");
  const catalogue = useApi(listAllPermissions, "permissions:all");

  /** Permission → names of the selected roles that grant it. */
  const inherited = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const r of roles.data?.data ?? []) {
      if (!roleIds.includes(r.id)) continue;
      for (const p of r.permission_list) (map[p] ??= []).push(r.name);
    }
    return map;
  }, [roles.data, roleIds]);

  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  const startOver = () => {
    setForm(EMPTY);
    setDepartments([]);
    setRoleIds([]);
    setPermissions([]);
    setError(null);
    setInvited(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await inviteAdminUser({
        email: form.email.trim(),
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        ...(form.phone_number.trim() && { phone_number: form.phone_number.trim() }),
        ...(form.role && { role: form.role }),
        ...(form.label.trim() && { label: form.label.trim() }),
        ...(departments.length && { departments }),
        ...(roleIds.length && { roles: roleIds }),
        ...(permissions.length && { permissions }),
      });
      setInvited({ user: res.data, message: res.message });
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(errorMessage(err, "Invitation failed"));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSubmitting(false);
    }
  };

  const header = (
    <PageHeader
      crumbs={["Admin console", "Admin users", "Invite"]}
      title="Invite an admin user"
      description="The account is created without a password. They get an email with a single-use link to set one, then sign in as usual."
      actions={
        <Link href="/admin" className={btnSecondary}>
          <Icon name="arrow_back" className="text-[16px]" /> All admins
        </Link>
      }
    />
  );

  if (invited) {
    return (
      <>
        {header}
        <Panel>
          <div className="p-6 space-y-4">
            <Alert tone="success">{invited.message}</Alert>
            <p className="text-body-md">
              <b>{invited.user.email}</b> can set their password from the link in their email. The link expires after a few days; you can resend it from their page.
            </p>
            <div className="flex gap-2">
              <Link href={`/admin/users/${invited.user.id}`} className={btnPrimary}>View admin user</Link>
              <button className={btnSecondary} onClick={startOver}>Invite another</button>
            </div>
          </div>
        </Panel>
      </>
    );
  }

  const viaRoles = Object.keys(inherited).filter((p) => !permissions.includes(p));

  return (
    <form onSubmit={submit} className="space-y-6">
      {header}
      {error && <Alert tone="error" onClose={() => setError(null)}>{error}</Alert>}

      <Panel title="Account">
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl">
          <Field label="Email *" hint="Must be on an allowed staff email domain." className="sm:col-span-2">
            <input className={inputCls} type="email" required value={form.email} onChange={set("email")} />
          </Field>
          <Field label="First name *">
            <input className={inputCls} required value={form.first_name} onChange={set("first_name")} />
          </Field>
          <Field label="Last name *">
            <input className={inputCls} required value={form.last_name} onChange={set("last_name")} />
          </Field>
          <Field label="Phone number">
            <input className={inputCls} value={form.phone_number} placeholder="+234…" onChange={set("phone_number")} />
          </Field>
        </div>
      </Panel>

      <Panel title="Profile">
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl">
          <Field label="Profile role">
            <select className={inputCls} value={form.role} onChange={set("role")}>
              <option value="">None</option>
              {ADMIN_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </Field>
          <Field label="Label" hint="Free text, e.g. a job title.">
            <input className={inputCls} value={form.label} onChange={set("label")} />
          </Field>
          <Field label="Departments" className="sm:col-span-2">
            <div className="flex flex-wrap gap-4">
              {DEPARTMENTS.map((d) => (
                <label key={d} className="flex items-center gap-1.5 text-body-sm">
                  <input type="checkbox" checked={departments.includes(d)} onChange={() => setDepartments((l) => toggle(l, d))} />
                  {labelize(d)}
                </label>
              ))}
            </div>
          </Field>
        </div>
      </Panel>

      <Panel title="Roles">
        <div className="p-4 space-y-2">
          <p className="text-body-sm text-on-surface-variant">
            The admin gets every permission of each role. Roles are the easiest way to keep access consistent across a team.
          </p>
          {roles.error ? (
            <Alert tone="error">{roles.error}</Alert>
          ) : roles.loading && !roles.data ? (
            <p className="text-[12px] text-outline">Loading roles…</p>
          ) : (roles.data?.data ?? []).length === 0 ? (
            <p className="text-[12px] text-outline">
              No roles yet. <Link className="text-secondary font-bold" href="/admin/roles">Create one</Link>, or grant permissions directly below.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {roles.data!.data.map((r) => (
                <label
                  key={r.id}
                  className={`flex items-start gap-2 p-3 rounded-lg border cursor-pointer transition-colors ${
                    roleIds.includes(r.id) ? "border-secondary bg-[#FFFBEB]" : "border-outline-variant hover:border-secondary"
                  }`}
                >
                  <input type="checkbox" className="mt-1" checked={roleIds.includes(r.id)} onChange={() => setRoleIds((l) => toggle(l, r.id))} />
                  <span className="min-w-0">
                    <span className="block font-bold text-primary text-body-sm">{r.name}</span>
                    <span className="block text-[11px] text-outline font-mono break-all">{r.permission_list.join(", ") || "No permissions"}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
      </Panel>

      <Panel title="Permissions">
        <div className="p-4 space-y-3">
          <p className="text-body-sm text-on-surface-variant">
            Grant permissions directly, on top of any roles. Choose an access level for each resource, or Custom to pick individual actions.
            You can only grant permissions you hold yourself.
          </p>
          {catalogue.error ? (
            <Alert tone="error">
              Couldn&apos;t load the permission catalogue: {catalogue.error}
              {" "}(Listing permissions needs <span className="font-mono">auth.view_permission</span>.)
            </Alert>
          ) : !catalogue.data ? (
            <Loading label="Loading permissions…" />
          ) : (
            <PermissionGrid permissions={catalogue.data} selected={permissions} onChange={setPermissions} inherited={inherited} />
          )}
        </div>
      </Panel>

      <Panel title="Overview">
        <div className="p-4 space-y-3">
          <p className="text-body-sm">
            {form.email.trim() ? <b>{form.email.trim()}</b> : "This admin"} will get{" "}
            <b>{roleIds.length}</b> role{roleIds.length === 1 ? "" : "s"} and <b>{permissions.length}</b> direct permission{permissions.length === 1 ? "" : "s"}.
          </p>
          <div>
            <p className="text-[10px] font-bold text-outline uppercase mb-1">Direct permissions</p>
            <PermissionChips permissions={[...permissions].sort()} onRemove={(p) => setPermissions((l) => l.filter((x) => x !== p))} />
          </div>
          {viaRoles.length > 0 && (
            <div>
              <p className="text-[10px] font-bold text-outline uppercase mb-1">Also granted by the selected roles</p>
              <PermissionChips permissions={viaRoles.sort()} />
            </div>
          )}
        </div>
        <div className="px-4 py-3 border-t border-outline-variant flex justify-end gap-2 bg-surface-container-lowest">
          <Link href="/admin" className={btnSecondary}>Cancel</Link>
          <button type="submit" className={btnPrimary} disabled={submitting}>
            <Icon name="send" className="text-[16px]" />
            {submitting ? "Sending…" : "Send invitation"}
          </button>
        </div>
      </Panel>
    </form>
  );
}
