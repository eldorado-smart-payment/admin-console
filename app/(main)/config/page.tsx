"use client";

import { useState } from "react";
import { EditSettingModal } from "@/components/config/EditSettingModal";
import { SOURCE_LABEL } from "@/components/config/source";
import {
  Alert, DataTable, FilterBar, Loading, NoticeBar, PageHeader, Panel, SearchField, SelectField, Tag, btnLink,
  type Column, type Notice,
} from "@/components/ui/kit";
import { displayValue } from "@/lib/config";
import { errorMessage, formatDateTime } from "@/lib/format";
import { listConfig, resetConfigSetting, type ConfigSetting } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const SOURCE_TONE = { database: "blue", environment: "grey", default: "grey" } as const;

export default function ConfigurationPage() {
  const { filters, set, reset } = useFilters({ category: "", search: "" });
  const { data, setData, loading, error } = useApi(() => listConfig(filters), JSON.stringify(filters));
  // Keep the full category list for the dropdown even while a category filter is applied.
  const all = useApi(() => listConfig(), "config:categories");
  const [editing, setEditing] = useState<ConfigSetting | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const replace = (updated: ConfigSetting) =>
    setData((d) => (d ? { ...d, settings: d.settings.map((s) => (s.key === updated.key ? updated : s)) } : d));

  const resetSetting = async (s: ConfigSetting) => {
    if (
      !window.confirm(
        `Remove the override for ${s.key}?\n\nIt goes back to the value in .env, or to the built-in default (${displayValue(s.default)}) if .env has none. This takes effect on the next request.`,
      )
    )
      return;
    setBusyKey(s.key);
    setNotice(null);
    try {
      const res = await resetConfigSetting(s.key);
      replace(res.data);
      setNotice({
        tone: "success",
        text: `${s.key} reset. It now uses ${SOURCE_LABEL[res.data.source].toLowerCase()}: ${displayValue(res.data.value)}.`,
      });
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusyKey(null);
    }
  };

  const columns: Column<ConfigSetting>[] = [
    {
      key: "key",
      header: "Setting",
      render: (s) => (
        <div className="min-w-48 max-w-90">
          <p className="font-mono text-[12px] font-bold text-primary break-all">{s.key}</p>
          {s.description && <p className="text-[12px] text-on-surface-variant">{s.description}</p>}
          <p className="text-[11px] text-outline">{s.format}</p>
        </div>
      ),
    },
    {
      key: "value",
      header: "Value in use",
      render: (s) => (
        <div>
          <p className="font-bold break-all tabular-nums">{displayValue(s.value)}</p>
          <div className="flex flex-wrap gap-1">
            <Tag tone={SOURCE_TONE[s.source]}>{SOURCE_LABEL[s.source]}</Tag>
            {s.editable === false && <Tag tone="grey">Read-only</Tag>}
          </div>
        </div>
      ),
    },
    { key: "default", header: "Default", render: (s) => <span className="break-all tabular-nums text-on-surface-variant">{displayValue(s.default)}</span> },
    { key: "updated_at", header: "Changed", className: "whitespace-nowrap", render: (s) => (s.overridden ? formatDateTime(s.updated_at) : "—") },
    {
      key: "actions",
      header: "",
      align: "right",
      className: "whitespace-nowrap",
      render: (s) =>
        s.editable === false ? (
          <span className="text-[11px] text-outline" title="Set in the server environment; not editable here">Environment only</span>
        ) : (
        <div className="flex gap-3 justify-end">
          <button className={btnLink} onClick={() => setEditing(s)}>Edit</button>
          {s.overridden && (
            <button className={btnLink} disabled={busyKey === s.key} onClick={() => resetSetting(s)}>
              {busyKey === s.key ? "Resetting…" : "Reset"}
            </button>
          )}
        </div>
      ),
    },
  ];

  const settings = data?.settings ?? [];
  const categories = all.data?.categories ?? data?.categories ?? [];
  const grouped = categories
    .map((c) => ({ category: c, rows: settings.filter((s) => s.category === c) }))
    .filter((g) => g.rows.length > 0);
  const ungrouped = settings.filter((s) => !categories.includes(s.category));
  if (ungrouped.length) grouped.push({ category: "Other", rows: ungrouped });

  return (
    <>
      <PageHeader
        crumbs={["Terminal", "Configuration"]}
        title="Configuration"
        description="Settings you can change without a deploy: fees and limits, finance audit thresholds, email branding and sending, messaging failover, Interswitch URLs and callback URLs. Changes apply on the next request."
      />
      <Alert tone="info">
        A value set here overrides the environment. <b>Reset</b> removes the override, so the .env value applies again, or the built-in default if .env has none.
        Keys, secrets, ids, 9PSB URLs, the merchant code and settings that need a restart are never listed; they stay in the environment.
        Provider URLs must stay on the provider&apos;s domain, callback URLs on our own hosts, and every URL must use https://.
        Settings marked <b>Read-only</b> are shown for reference only.
      </Alert>
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />

      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Key or description, e.g. CARD or fee" />
        <SelectField
          label="Category"
          value={filters.category}
          onChange={(v) => set("category", v)}
          options={categories.map((c) => ({ value: c, label: c }))}
          className="w-full sm:w-60"
        />
      </FilterBar>

      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : !data ? (
        <Loading label="Loading settings..." />
      ) : grouped.length === 0 ? (
        <Panel><p className="p-6 text-center text-body-sm text-on-surface-variant">No settings match these filters.</p></Panel>
      ) : (
        grouped.map((g) => (
          <Panel key={g.category} title={`${g.category} (${g.rows.length})`}>
            <DataTable columns={columns} rows={g.rows} rowKey={(s) => s.key} loading={loading} />
          </Panel>
        ))
      )}

      {editing && (
        <EditSettingModal
          setting={editing}
          onClose={() => setEditing(null)}
          onSaved={(updated) => {
            replace(updated);
            setEditing(null);
            setNotice({ tone: "success", text: `${updated.key} is now ${displayValue(updated.value)}. It takes effect on the next request.` });
          }}
        />
      )}
    </>
  );
}
