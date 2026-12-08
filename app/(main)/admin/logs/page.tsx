"use client";

import { useRouter } from "next/navigation";
import {
  BOOL_OPTIONS, DataTable, ExportButtons, FilterBar, PageHeader, Pager, Panel, SearchField, SelectField, Tag, TextField,
  type Column,
} from "@/components/ui/kit";
import { formatDateTime } from "@/lib/format";
import { LOGS_PATH, exportFile, listLogActions, listLogs, type LogEntry } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const columns: Column<LogEntry>[] = [
  { key: "timestamp", header: "Time", className: "whitespace-nowrap", render: (e) => formatDateTime(e.timestamp) },
  { key: "user", header: "Admin", render: (e) => e.user?.email ?? "—" },
  { key: "action", header: "Action", render: (e) => <span className="font-mono text-[12px] font-bold">{e.action}</span> },
  {
    key: "target",
    header: "Target",
    render: (e) => (e.model ? <span className="font-mono text-[12px]">{e.model}{e.object_id != null ? ` #${e.object_id}` : ""}</span> : "—"),
  },
  {
    key: "request",
    header: "Request",
    render: (e) => {
      const d = e.data ?? {};
      if (!d.method) return <span className="text-outline">—</span>;
      return (
        <span className="font-mono text-[12px]">
          {String(d.method)} {String(d.path ?? "")}
        </span>
      );
    },
  },
  {
    key: "result",
    header: "Result",
    render: (e) => {
      const d = e.data ?? {};
      if (typeof d.succeeded !== "boolean") return <span className="text-outline">—</span>;
      return <Tag tone={d.succeeded ? "green" : "red"}>{String(d.status_code ?? (d.succeeded ? "ok" : "failed"))}</Tag>;
    },
  },
];

export default function AuditLogPage() {
  const router = useRouter();
  const { filters, set, reset, page, setPage } = useFilters({
    search: "",
    user_email: "",
    action: "",
    model: "",
    object_id: "",
    source: "",
    succeeded: "",
    date_from: "",
    date_to: "",
  });
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error } = useApi(() => listLogs(query), `logs:${JSON.stringify(query)}`);
  const actions = useApi(listLogActions, "log-actions");

  return (
    <>
      <PageHeader
        crumbs={["Admin console", "Audit log"]}
        title="Audit log"
        description="Every create, update and delete made by staff through this API or Django admin, including failed requests. Newest first."
        actions={<ExportButtons onExport={(fmt) => exportFile(LOGS_PATH, filters, fmt, "staff-audit-log")} />}
      />
      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Action, email, path or view" />
        <SelectField
          label="Action"
          value={filters.action}
          onChange={(v) => set("action", v)}
          options={(actions.data ?? []).map((a) => ({ value: a, label: a }))}
          className="w-52"
        />
        <SearchField label="Admin email" value={filters.user_email} onChange={(v) => set("user_email", v)} className="w-48" />
        <TextField label="Model" value={filters.model} onChange={(v) => set("model", v.trim())} placeholder="auth.group" className="w-40" />
        <TextField label="Object ID" value={filters.object_id} onChange={(v) => set("object_id", v.trim())} className="w-24" />
        <SelectField
          label="Source"
          value={filters.source}
          onChange={(v) => set("source", v)}
          options={[{ value: "staff_api", label: "Staff API" }, { value: "django_admin", label: "Django admin" }]}
          className="w-36"
        />
        <SelectField label="Succeeded" value={filters.succeeded} onChange={(v) => set("succeeded", v)} options={BOOL_OPTIONS} className="w-28" />
        <TextField label="From" type="date" value={filters.date_from} onChange={(v) => set("date_from", v)} className="w-40" />
        <TextField label="To" type="date" value={filters.date_to} onChange={(v) => set("date_to", v)} className="w-40" />
      </FilterBar>
      <Panel>
        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(e) => e.id}
          loading={loading}
          error={error}
          empty="No audit entries match these filters."
          onRowClick={(e) => router.push(`/admin/logs/${e.id}`)}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
    </>
  );
}
