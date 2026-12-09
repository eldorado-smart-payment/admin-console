"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, Field, FilterBar, Modal, NoticeBar, PageHeader, Pager, Panel, SelectField, Tag, TextField, btnPrimary,
  btnSecondary, inputCls, type Column, type Notice,
} from "@/components/ui/kit";
import { errorMessage, formatDateTime, formatMoney, labelize } from "@/lib/format";
import {
  PROVIDERS, SETTLEMENT_BATCH_STATUSES, SETTLEMENT_SOURCES, listSettlements, pullSettlements, uploadSettlement,
  type SettlementBatch,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

const columns: Column<SettlementBatch>[] = [
  { key: "settlement_date", header: "Date", className: "whitespace-nowrap font-bold text-primary" },
  { key: "provider", header: "Provider" },
  { key: "source", header: "Source", render: (b) => labelize(b.source) },
  { key: "total_count", header: "Lines", align: "right" },
  { key: "total_amount", header: "Amount", align: "right", className: "tabular-nums", render: (b) => formatMoney(b.total_amount) },
  { key: "total_settled", header: "Settled", align: "right", className: "tabular-nums", render: (b) => formatMoney(b.total_settled) },
  {
    key: "match_counts",
    header: "Matching",
    render: (b) => (
      <div className="flex flex-wrap gap-1">
        {Object.entries(b.match_counts ?? {}).map(([k, n]) => (
          <Tag key={k} value={k}>{labelize(k)} {n}</Tag>
        ))}
      </div>
    ),
  },
  { key: "status", header: "Status", render: (b) => <Tag value={b.status} /> },
  { key: "created_at", header: "Created", className: "whitespace-nowrap", render: (b) => formatDateTime(b.created_at) },
];

export default function SettlementsPage() {
  const router = useRouter();
  const { filters, set, reset, page, setPage } = useFilters({ provider: "", source: "", status: "", settlement_date: "" });
  const [modal, setModal] = useState<"upload" | "pull" | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error, reload } = useApi(() => listSettlements(query), `settlements:${JSON.stringify(query)}`);

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Settlements"]}
        title="Provider settlements"
        description="Settlement and statement reports from providers, matched line by line against the journal."
        actions={
          <>
            <button className={btnSecondary} onClick={() => setModal("pull")}>
              <Icon name="cloud_sync" className="text-[18px]" /> Pull from providers
            </button>
            <button className={btnPrimary} onClick={() => setModal("upload")}>
              <Icon name="upload_file" className="text-[18px]" /> Upload file
            </button>
          </>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <SelectField label="Provider" value={filters.provider} onChange={(v) => set("provider", v)} options={PROVIDERS} className="w-36" />
        <SelectField label="Source" value={filters.source} onChange={(v) => set("source", v)} options={SETTLEMENT_SOURCES} className="w-28" />
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={SETTLEMENT_BATCH_STATUSES} className="w-32" />
        <TextField label="Settlement date" type="date" value={filters.settlement_date} onChange={(v) => set("settlement_date", v)} className="w-40" />
      </FilterBar>
      <Panel>
        <DataTable
          columns={columns}
          rows={data?.data ?? []}
          rowKey={(b) => b.id}
          loading={loading}
          error={error}
          empty="No settlement batches."
          onRowClick={(b) => router.push(`/finance/settlements/${b.id}`)}
        />
        <Pager meta={data} onPage={setPage} />
      </Panel>

      {modal === "upload" && (
        <UploadModal
          onClose={() => setModal(null)}
          onUploaded={(batchId) => router.push(`/finance/settlements/${batchId}`)}
        />
      )}
      {modal === "pull" && (
        <PullModal
          onClose={() => setModal(null)}
          onQueued={(text) => {
            setModal(null);
            setNotice({ tone: "success", text });
            reload();
          }}
        />
      )}
    </>
  );
}

function UploadModal({ onClose, onUploaded }: { onClose: () => void; onUploaded: (batchId: number) => void }) {
  const [provider, setProvider] = useState("");
  const [date, setDate] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [columnMap, setColumnMap] = useState("");
  const [reconcile, setReconcile] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  let mapError: string | null = null;
  if (columnMap.trim()) {
    try {
      const parsed = JSON.parse(columnMap);
      if (typeof parsed !== "object" || Array.isArray(parsed) || parsed === null) mapError = "Must be a JSON object";
    } catch {
      mapError = "Not valid JSON";
    }
  }
  const tooBig = file ? file.size > 20 * 1024 * 1024 : false;
  const ready = provider && date && file && !mapError && !tooBig;

  const submit = async () => {
    if (!ready || !file) return;
    setBusy(true);
    setError(null);
    try {
      const res = await uploadSettlement({ provider, settlement_date: date, file, column_map: columnMap, reconcile });
      onUploaded(res.data.batch.id);
    } catch (err) {
      setError(errorMessage(err, "Upload failed"));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Upload settlement file"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={!ready || busy} onClick={submit}>{busy ? "Uploading…" : "Upload"}</button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Provider">
          <select className={inputCls} value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option value="">Choose…</option>
            {PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </Field>
        <Field label="Settlement date">
          <input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <Field label="File" hint={tooBig ? <span className="text-error">Larger than 20 MB</span> : ".csv or .xlsx, up to 20 MB"}>
        <input className={inputCls} type="file" accept=".csv,.xlsx,.xlsm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </Field>
      <Field
        label="Column map (optional)"
        hint={mapError ? <span className="text-error">{mapError}</span> : 'Only if the file\'s headers aren\'t recognised, e.g. {"amount": "Txn Amount"}'}
      >
        <textarea className={`${inputCls} font-mono min-h-16`} value={columnMap} onChange={(e) => setColumnMap(e.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-body-sm">
        <input type="checkbox" checked={reconcile} onChange={(e) => setReconcile(e.target.checked)} /> Reconcile immediately
      </label>
    </Modal>
  );
}

function PullModal({ onClose, onQueued }: { onClose: () => void; onQueued: (text: string) => void }) {
  const [date, setDate] = useState("");
  const [providers, setProviders] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await pullSettlements({
        ...(date && { settlement_date: date }),
        ...(providers.length && { providers }),
      });
      onQueued(`${res.message} for ${res.data.settlement_date} (task ${res.data.task_id}). New batches appear here when it finishes.`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Pull settlements from providers"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={busy} onClick={submit}>{busy ? "Queuing…" : "Queue pull"}</button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <p className="text-body-sm text-on-surface-variant">Queues a background pull and reconciliation. Runs in the background; it does not finish immediately.</p>
      <Field label="Settlement date" hint="Leave empty for yesterday.">
        <input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label="Providers" hint="Leave all unticked for every provider.">
        <div className="flex gap-4">
          {PROVIDERS.map((p) => (
            <label key={p} className="flex items-center gap-1.5 text-body-sm">
              <input
                type="checkbox"
                checked={providers.includes(p)}
                onChange={() => setProviders((l) => (l.includes(p) ? l.filter((x) => x !== p) : [...l, p]))}
              />
              {p}
            </label>
          ))}
        </div>
      </Field>
    </Modal>
  );
}
