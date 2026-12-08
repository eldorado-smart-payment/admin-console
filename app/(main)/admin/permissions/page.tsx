"use client";

import { DataTable, FilterBar, PageHeader, Pager, Panel, SearchField, TextField, type Column } from "@/components/ui/kit";
import { listPermissions, type Permission } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const columns: Column<Permission>[] = [
  { key: "permission", header: "Permission", render: (p) => <span className="font-mono text-[12px] text-primary">{p.permission}</span> },
  { key: "name", header: "Description" },
  { key: "app_label", header: "App" },
  { key: "model", header: "Model" },
  { key: "id", header: "ID", align: "right" },
];

export default function PermissionCataloguePage() {
  const { filters, set, reset, page, setPage } = useFilters({ app_label: "", search: "" });
  const query = { ...filters, page, page_size: 50 };
  const { data, loading, error } = useApi(() => listPermissions(query), `permission-list:${JSON.stringify(query)}`);

  return (
    <>
      <PageHeader
        crumbs={["Admin console", "Permission catalogue"]}
        title="Permission catalogue"
        description="Every permission that can be granted to an admin user or a role."
      />
      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Codename or name" />
        <TextField label="App label" value={filters.app_label} onChange={(v) => set("app_label", v.trim())} placeholder="e.g. finance_audit" />
      </FilterBar>
      <Panel>
        <DataTable columns={columns} rows={data?.data ?? []} rowKey={(p) => p.id} loading={loading} error={error} />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}
