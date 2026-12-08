"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PermissionChips, PermissionPicker } from "@/components/admin/PermissionPicker";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, Field, FilterBar, Modal, PageHeader, Pager, Panel, SearchField, btnPrimary, btnSecondary, inputCls,
  type Column,
} from "@/components/ui/kit";
import { errorMessage } from "@/lib/format";
import { createRole, listRoles, type Role } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const SUGGESTED: { name: string; permissions: string[] }[] = [
  { name: "Finance – read", permissions: ["finance_audit.view_financial_audit"] },
  { name: "Finance – operations", permissions: ["finance_audit.view_financial_audit", "finance_audit.manage_financial_audit"] },
  { name: "Finance – wallet adjustments", permissions: ["finance_audit.view_financial_audit", "finance_audit.adjust_provider_wallet"] },
  {
    name: "Admin managers",
    permissions: ["staff.view_adminuser", "staff.add_adminuser", "staff.change_adminuser", "auth.view_group", "auth.view_permission"],
  },
];

const columns: Column<Role>[] = [
  { key: "name", header: "Role", render: (r) => <span className="font-bold text-primary">{r.name}</span> },
  {
    key: "permission_list",
    header: "Permissions",
    render: (r) => <span className="font-mono text-[12px]">{r.permission_list.join(", ") || "—"}</span>,
  },
  { key: "member_count", header: "Members", align: "right", render: (r) => r.member_count },
];

export default function RolesPage() {
  const router = useRouter();
  const { filters, set, page, setPage } = useFilters({ search: "" });
  const [creating, setCreating] = useState(false);

  const query = { ...filters, page, page_size: 20 };
  const { data, loading, error } = useApi(() => listRoles(query), `role-list:${JSON.stringify(query)}`);

  return (
    <>
      <PageHeader
        crumbs={["Admin console", "Roles"]}
        title="Roles"
        description="A role is a named set of permissions. Admin users get every permission of every role they belong to."
        actions={
          <button className={btnPrimary} onClick={() => setCreating(true)}>
            <Icon name="add" className="text-[18px]" /> New role
          </button>
        }
      />
      <FilterBar>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Role name" />
      </FilterBar>
      <Panel>
        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(r) => r.id}
          loading={loading}
          error={error}
          empty="No roles yet."
          onRowClick={(r) => router.push(`/admin/roles/${r.id}`)}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>

      {creating && (
        <CreateRoleModal
          onClose={() => setCreating(false)}
          onCreated={(role) => router.push(`/admin/roles/${role.id}`)}
        />
      )}
    </>
  );
}

function CreateRoleModal({ onClose, onCreated }: { onClose: () => void; onCreated: (r: Role) => void }) {
  const [name, setName] = useState("");
  const [permissions, setPermissions] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await createRole({ name: name.trim(), permissions });
      onCreated(res.data);
    } catch (err) {
      setError(errorMessage(err, "Could not create role"));
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="New role"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button type="submit" form="create-role" className={btnPrimary} disabled={submitting || !name.trim()}>
            {submitting ? "Creating…" : "Create role"}
          </button>
        </>
      }
    >
      <form id="create-role" onSubmit={submit} className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        <div>
          <span className="block text-[10px] font-bold text-outline uppercase mb-1">Start from a suggestion</span>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED.map((s) => (
              <button
                key={s.name}
                type="button"
                className="px-2 py-1 rounded-full border border-outline-variant text-[12px] hover:border-secondary"
                onClick={() => {
                  setName(s.name);
                  setPermissions(s.permissions);
                }}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
        <Field label="Name *" hint="Unique, case-insensitive.">
          <input className={inputCls} required value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div>
          <span className="block text-[10px] font-bold text-outline uppercase mb-1">Permissions</span>
          <PermissionChips permissions={permissions} onRemove={(p) => setPermissions((l) => l.filter((x) => x !== p))} />
          <div className="mt-2">
            <PermissionPicker exclude={permissions} onPick={(p) => setPermissions((l) => [...l, p])} />
          </div>
          <p className="text-[11px] text-outline mt-1">You can only include permissions you hold yourself.</p>
        </div>
      </form>
    </Modal>
  );
}
