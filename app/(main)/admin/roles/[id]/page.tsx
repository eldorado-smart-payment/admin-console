"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { adminName } from "@/components/admin/adminStatus";
import { PermissionGrid } from "@/components/admin/PermissionGrid";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, Field, Loading, NoticeBar, PageHeader, Panel, btnDanger, btnLink, btnPrimary, btnSecondary, inputCls,
  type Notice,
} from "@/components/ui/kit";
import { errorMessage } from "@/lib/format";
import { deleteRole, getRole, listAdminUsers, listAllPermissions, setRoleMembers, updateRole, type Role, type RoleMember } from "@/lib/staffApi";
import { useApi, useDebounced } from "@/lib/useApi";

export default function RoleDetailPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const router = useRouter();
  const { data: role, setData: setRole, loading, error } = useApi(() => getRole(id), `role:${id}`);
  const catalogue = useApi(listAllPermissions, "permissions:all");
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  // Editable copy of the role's definition; reset whenever the server copy changes.
  const [name, setName] = useState("");
  const [permissions, setPermissions] = useState<string[]>([]);
  const [syncedRole, setSyncedRole] = useState<Role | null>(null);
  if (role && role !== syncedRole) {
    setSyncedRole(role);
    setName(role.name);
    setPermissions(role.permission_list);
  }

  const run = async (fn: () => Promise<{ message: string; data?: Role }>) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fn();
      // PATCH returns the role without members; keep the members we already have.
      const saved = res.data;
      if (saved) setRole((prev) => ({ ...saved, members: saved.members ?? prev?.members }));
      setNotice({ tone: "success", text: res.message || "Saved" });
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
    }
    setBusy(false);
  };

  if (loading && !role) return <Loading label="Loading role..." />;
  if (error && !role) return <Alert tone="error">{error}</Alert>;
  if (!role) return null;

  const nameDirty = name.trim() !== role.name;
  const permsDirty = [...permissions].sort().join() !== [...role.permission_list].sort().join();
  const members = role.members ?? [];

  const save = () => {
    const body: { name?: string; permissions?: string[] } = {};
    if (nameDirty) body.name = name.trim();
    if (permsDirty) body.permissions = permissions;
    run(() => updateRole(role.id, body));
  };

  const remove = async () => {
    if (!window.confirm(`Delete the role "${role.name}"? This can't be undone.`)) return;
    setBusy(true);
    try {
      await deleteRole(role.id);
      router.push("/admin/roles");
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        crumbs={["Admin console", "Roles", role.name]}
        title={role.name}
        description={`${role.member_count} member${role.member_count === 1 ? "" : "s"}`}
        actions={
          <>
            <Link href="/admin/roles" className={btnSecondary}>
              <Icon name="arrow_back" className="text-[16px]" /> All roles
            </Link>
            <button
              className={btnDanger}
              disabled={busy || role.member_count > 0}
              title={role.member_count > 0 ? "Remove every member before deleting this role" : undefined}
              onClick={remove}
            >
              <Icon name="delete" className="text-[16px]" /> Delete role
            </button>
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />

      <Panel
        title="Definition"
        actions={
          <>
            <button
              className={btnSecondary}
              disabled={busy || (!nameDirty && !permsDirty)}
              onClick={() => {
                setName(role.name);
                setPermissions(role.permission_list);
              }}
            >
              Discard
            </button>
            <button className={btnPrimary} disabled={busy || (!nameDirty && !permsDirty) || !name.trim()} onClick={save}>
              Save changes
            </button>
          </>
        }
      >
        <div className="p-4 space-y-3">
          <Field label="Name" className="max-w-md">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div>
            <span className="block text-[10px] font-bold text-outline uppercase mb-1">Permissions</span>
            <p className="text-[11px] text-outline mb-2">
              Saving replaces the whole list and applies to every member. You must hold both the role&apos;s current permissions and any you add.
            </p>
            {catalogue.error ? (
              <Alert tone="error">{catalogue.error}</Alert>
            ) : !catalogue.data ? (
              <Loading label="Loading the permission catalogue..." />
            ) : (
              <PermissionGrid permissions={catalogue.data} selected={permissions} onChange={setPermissions} disabled={busy} />
            )}
          </div>
        </div>
      </Panel>

      <Panel title="Members">
        <div className="p-4 border-b border-outline-variant">
          <AddMember
            exclude={members.map((m) => m.id)}
            disabled={busy}
            onAdd={(userId) => run(() => setRoleMembers(role.id, [userId], "add"))}
          />
        </div>
        <DataTable<RoleMember>
          columns={[
            {
              key: "name",
              header: "Admin",
              render: (m) => (
                <Link href={`/admin/users/${m.id}`} className="font-bold text-primary hover:underline">
                  {adminName(m)}
                </Link>
              ),
            },
            { key: "email", header: "Email" },
            {
              key: "actions",
              header: "",
              align: "right",
              render: (m) => (
                <button
                  className={btnLink}
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`Remove ${m.email} from ${role.name}?`)) run(() => setRoleMembers(role.id, [m.id], "remove"));
                  }}
                >
                  Remove
                </button>
              ),
            },
          ]}
          rows={members}
          rowKey={(m) => m.id}
          empty="No members yet."
        />
      </Panel>
    </>
  );
}

function AddMember({ exclude, onAdd, disabled }: { exclude: number[]; onAdd: (id: number) => void; disabled: boolean }) {
  const [term, setTerm] = useState("");
  const search = useDebounced(term.trim(), 300);
  const { data, loading } = useApi(() => listAdminUsers({ search, page_size: 10 }), search ? `members:${search}` : null);
  const options = (data?.data ?? []).filter((u) => !exclude.includes(u.id));

  return (
    <div className="relative max-w-xl">
      <Field label="Add member">
        <input
          className={inputCls}
          placeholder="Search admin users by email or name"
          value={term}
          disabled={disabled}
          onChange={(e) => setTerm(e.target.value)}
        />
      </Field>
      {search && (
        <div className="absolute z-10 left-0 right-0 mt-1 bg-white border border-outline-variant rounded-lg shadow-lg max-h-64 overflow-y-auto">
          {loading ? (
            <p className="p-2 text-[12px] text-outline">Searching…</p>
          ) : options.length === 0 ? (
            <p className="p-2 text-[12px] text-outline">No matching admin users.</p>
          ) : (
            options.map((u) => (
              <button
                key={u.id}
                type="button"
                className="block w-full text-left px-3 py-2 hover:bg-surface-container-low"
                onClick={() => {
                  onAdd(u.id);
                  setTerm("");
                }}
              >
                <span className="block text-body-sm font-bold text-primary">{adminName(u)}</span>
                <span className="block text-[11px] text-on-surface-variant">{u.email}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
