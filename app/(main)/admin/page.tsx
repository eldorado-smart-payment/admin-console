"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AdminStatusTag, adminName } from "@/components/admin/adminStatus";
import { Icon } from "@/components/ui/Icon";
import {
  BOOL_OPTIONS, DataTable, FilterBar, PageHeader, Pager, Panel, SearchField, SelectField, btnPrimary, type Column,
} from "@/components/ui/kit";
import { formatDateTime } from "@/lib/format";
import { ADMIN_ROLES, listAdminUsers, listRoles, type AdminUser } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const columns: Column<AdminUser>[] = [
  {
    key: "user",
    header: "Admin",
    render: (u) => (
      <div>
        <p className="font-bold text-primary flex items-center gap-1.5">
          {adminName(u)}
          {u.is_owner && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-secondary-container px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-on-secondary-fixed">
              <Icon name="workspace_premium" className="text-[13px]" />
              Owner
            </span>
          )}
        </p>
        <p className="text-[12px] text-outline">{u.email}</p>
      </div>
    ),
  },
  {
    key: "profile",
    header: "Profile role",
    render: (u) => (
      <div>
        <p>{u.profile?.role || "—"}</p>
        {u.profile?.label && <p className="text-[12px] text-outline">{u.profile.label}</p>}
      </div>
    ),
  },
  {
    key: "roles",
    header: "Roles",
    render: (u) => (u.roles.length ? u.roles.map((r) => r.name).join(", ") : <span className="text-outline">—</span>),
  },
  { key: "status", header: "Status", render: (u) => <AdminStatusTag user={u} /> },
  { key: "last_login", header: "Last login", render: (u) => formatDateTime(u.last_login) },
];

const isOwner = (u: AdminUser) => !!u.is_owner;

export default function AdminUsersPage() {
  const router = useRouter();
  const { filters, set, reset, page, setPage } = useFilters({
    search: "",
    is_active: "",
    role: "",
    group: "",
    invitation_pending: "",
  });
  const query = { ...filters, page, page_size: 20 };
  const { data, loading, error } = useApi(() => listAdminUsers(query), `admin-users:${JSON.stringify(query)}`);
  const roles = useApi(() => listRoles({ page_size: 100 }), "roles:all");

  return (
    <>
      <PageHeader
        crumbs={["Admin console", "Admin users"]}
        title="Admin users"
        description="Invite staff to the dashboard and manage their access."
        actions={
          <Link href="/admin/invite" className={btnPrimary}>
            <Icon name="person_add" className="text-[18px]" />
            Invite admin
          </Link>
        }
      />

      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Email, name or username" />
        <SelectField label="Active" value={filters.is_active} onChange={(v) => set("is_active", v)} options={BOOL_OPTIONS} className="w-28" />
        <SelectField label="Profile role" value={filters.role} onChange={(v) => set("role", v)} options={ADMIN_ROLES.map((r) => ({ value: r, label: r }))} className="w-32" />
        <SelectField
          label="Role"
          value={filters.group}
          onChange={(v) => set("group", v)}
          options={(roles.data?.data ?? []).map((r) => ({ value: String(r.id), label: r.name }))}
        />
        <SelectField label="Invite pending" value={filters.invitation_pending} onChange={(v) => set("invitation_pending", v)} options={BOOL_OPTIONS} className="w-32" />
      </FilterBar>

      <Panel>
        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(u) => u.id}
          loading={loading}
          error={error}
          empty="No admin users match these filters."
          onRowClick={(u) => router.push(`/admin/users/${u.id}`)}
          pinned={isOwner}
          rowClassName={(u) => (u.is_owner ? "bg-secondary-fixed hover:bg-secondary-fixed-dim/60 shadow-[inset_4px_0_0_var(--color-secondary-fixed-dim)]" : undefined)}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}
