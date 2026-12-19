"use client";

import { useState } from "react";
import { useBillerTypeOptions } from "@/components/finance/billAudit";
import { ReasonModal } from "@/components/support/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, Field, FilterBar, NoticeBar, PageHeader, Pager, Panel, SearchField, SelectField, Tag, btnLink, btnSecondary, inputCls,
  type Column, type Notice,
} from "@/components/ui/kit";
import { errorMessage, formatDateTime } from "@/lib/format";
import { BILL_PROVIDERS, listBillerCatalogue, refreshBillerCatalogue, type BillerCatalogueEntry } from "@/lib/staffApi";
import { setBillerType } from "@/lib/supportApi";
import { useApi, useFilters } from "@/lib/useApi";

const baseColumns: Column<BillerCatalogueEntry>[] = [
  { key: "provider", header: "Provider", className: "font-bold" },
  { key: "biller_name", header: "Biller", render: (b) => b.biller_name || "—" },
  { key: "biller_code", header: "Code", render: (b) => <span className="font-mono text-[12px]">{b.biller_code}</span> },
  { key: "provider_category", header: "Provider's category", render: (b) => b.provider_category || "—" },
  {
    key: "biller_type",
    header: "Biller type",
    render: (b) => (
      <div className="flex flex-wrap gap-1">
        <Tag tone={b.biller_type === "UNCATEGORISED" ? "amber" : "blue"}>{b.biller_type}</Tag>
        {b.type_locked && <Tag tone="grey">Corrected by hand</Tag>}
      </div>
    ),
  },
  { key: "updated_at", header: "Updated", className: "whitespace-nowrap", render: (b) => formatDateTime(b.updated_at) },
];

export default function BillerCataloguePage() {
  const { filters, set, reset, page, setPage } = useFilters({ provider: "", biller_type: "", search: "" });
  const query = { ...filters, page, page_size: 50 };
  const { data, loading, error, reload } = useApi(() => listBillerCatalogue(query), `bill-catalogue:${JSON.stringify(query)}`);
  const types = useBillerTypeOptions();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [correcting, setCorrecting] = useState<BillerCatalogueEntry | null>(null);
  const columns: Column<BillerCatalogueEntry>[] = [
    ...baseColumns,
    { key: "fix", header: "", align: "right", render: (b) => <button className={btnLink} onClick={() => setCorrecting(b)}>Correct type</button> },
  ];

  const refresh = async () => {
    if (!window.confirm("Reload 9PSB's biller catalogue and re-categorise existing 9PSB bills? This runs in the background.")) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await refreshBillerCatalogue();
      setNotice({ tone: "success", text: `Biller catalogue refresh queued (task ${res.data.task_id}). Reload this page in a few minutes.` });
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
    }
    setBusy(false);
  };

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Bill audit", "Biller catalogue"]}
        title="Biller catalogue"
        description="Known billers and their biller type. 9PSB bills record only the biller id, so this is where their type and name come from."
        actions={
          <button className={btnSecondary} disabled={busy} onClick={refresh}>
            <Icon name="sync" className="text-[16px]" /> {busy ? "Queueing…" : "Refresh from 9PSB"}
          </button>
        }
      />
      <Alert tone="info">
        The catalogue reloads from 9PSB every Sunday at 02:15 and on demand. Use <b>Correct type</b> to fix a wrong type; corrections are
        marked <b>Corrected by hand</b> and survive later refreshes.
      </Alert>
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <SelectField label="Provider" value={filters.provider} onChange={(v) => set("provider", v)} options={BILL_PROVIDERS} className="w-36" />
        <SelectField label="Biller type" value={filters.biller_type} onChange={(v) => set("biller_type", v)} options={types} />
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Biller name, code or provider category" />
      </FilterBar>
      <Panel>
        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(b) => b.id}
          loading={loading}
          error={error}
          empty="No billers match these filters."
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>
      {correcting && (
        <CorrectType
          entry={correcting}
          options={types}
          onClose={() => setCorrecting(null)}
          onDone={(text) => {
            setCorrecting(null);
            setNotice({ tone: "success", text });
            reload();
          }}
        />
      )}
    </>
  );
}

function CorrectType({ entry, options, onClose, onDone }: {
  entry: BillerCatalogueEntry;
  options: { value: string; label: string }[];
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const [type, setType] = useState(entry.biller_type);
  return (
    <ReasonModal
      title={`Correct ${entry.biller_name || entry.biller_code}`}
      button="Save type"
      ready={!!type && type !== entry.biller_type}
      effect={<p>The entry is then locked, so later refreshes from 9PSB keep your correction.</p>}
      onSubmit={async (reason) => (await setBillerType(entry.id, type, reason)).message || "Biller type corrected"}
      onClose={onClose}
      onDone={onDone}
    >
      <Field label="Biller type">
        <select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>
          {!options.some((o) => o.value === entry.biller_type) && <option value={entry.biller_type}>{entry.biller_type}</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </Field>
    </ReasonModal>
  );
}
