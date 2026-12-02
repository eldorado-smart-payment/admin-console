"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { Alert, DetailGrid, JsonBlock, Loading, PageHeader, Panel, btnSecondary } from "@/components/ui/kit";
import { formatDateTime } from "@/lib/format";
import { getLog } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

export default function AuditLogDetailPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const { data: entry, loading, error } = useApi(() => getLog(id), `log:${id}`);

  if (loading && !entry) return <Loading label="Loading audit entry..." />;
  if (error) return <Alert tone="error">{error}</Alert>;
  if (!entry) return null;

  const d = entry.data ?? {};

  return (
    <>
      <PageHeader
        crumbs={["Admin console", "Audit log", `#${entry.id}`]}
        title={<span className="font-mono">{entry.action}</span>}
        description={formatDateTime(entry.timestamp)}
        actions={
          <Link href="/admin/logs" className={btnSecondary}>
            <Icon name="arrow_back" className="text-[16px]" /> Audit log
          </Link>
        }
      />
      <Panel title="Entry">
        <DetailGrid
          items={[
            { label: "Admin", value: entry.user ? `${entry.user.name || entry.user.email} (${entry.user.email})` : "—" },
            { label: "Target", value: entry.model ? `${entry.model}${entry.object_id != null ? ` #${entry.object_id}` : ""}` : "—" },
            { label: "Source", value: d.source ? String(d.source) : "—" },
            { label: "Request", value: d.method ? `${d.method} ${d.path ?? ""}` : "—" },
            { label: "View", value: d.view ? String(d.view) : "—" },
            { label: "Status", value: d.status_code != null ? `${d.status_code} (${d.succeeded ? "succeeded" : "failed"})` : "—" },
            { label: "IP", value: d.ip ? String(d.ip) : "—" },
            { label: "Request ID", value: d.request_id ? String(d.request_id) : "—" },
          ]}
        />
      </Panel>
      <Panel title="Data">
        <JsonBlock value={entry.data} />
      </Panel>
    </>
  );
}
