"use client";

import { useState } from "react";
import { useBillerTypeOptions } from "@/components/finance/billAudit";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, FilterBar, NoticeBar, PageHeader, Pager, Panel, SearchField, SelectField, Tag, btnSecondary,
  type Column, type Notice,
} from "@/components/ui/kit";
import { errorMessage, formatDateTime } from "@/lib/format";
import { BILL_PROVIDERS, listBillerCatalogue, refreshBillerCatalogue, type BillerCatalogueEntry } from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const columns: Column<BillerCatalogueEntry>[] = [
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
  const { data, loading, error } = useApi(() => listBillerCatalogue(query), `bill-catalogue:${JSON.stringify(query)}`);
  const types = useBillerTypeOptions();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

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
        The catalogue reloads from 9PSB every Sunday at 02:15 and on demand. A wrong type can be corrected in Django admin; corrections
        are marked <b>Corrected by hand</b> and survive later refreshes.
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
    </>
  );
}
