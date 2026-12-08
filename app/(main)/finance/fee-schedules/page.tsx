"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, BOOL_OPTIONS, DataTable, Field, FilterBar, Modal, NoticeBar, PageHeader, Pager, Panel, SelectField, Tag, btnLink,
  btnPrimary, btnSecondary, inputCls, type Column, type Notice,
} from "@/components/ui/kit";
import { errorMessage, formatDateTime, formatMoney, labelize } from "@/lib/format";
import {
  CHANNELS, FEE_TYPES, PROVIDERS, createFeeSchedule, listFeeSchedules, updateFeeSchedule, type FeeSchedule,
  type FeeSchedulePayload,
} from "@/lib/staffApi";
import { useApi, useFilters } from "@/lib/useApi";

function describeRate(f: FeeSchedule) {
  if (f.fee_type === "flat") return formatMoney(f.flat_amount);
  const pct = `${Number(f.percent)}%`;
  return f.fee_type === "percent_capped" ? `${pct}, capped at ${formatMoney(f.cap)}` : pct;
}

function describeBand(f: FeeSchedule) {
  if (f.min_amount == null && f.max_amount == null) return "Any amount";
  return `${f.min_amount != null ? formatMoney(f.min_amount) : "0"} – ${f.max_amount != null ? formatMoney(f.max_amount) : "∞"}`;
}

/** datetime-local value ("2026-12-01T10:00") → ISO string with the browser's offset. */
function localToIso(value: string) {
  return value ? new Date(value).toISOString() : "";
}

export default function FeeSchedulesPage() {
  const { filters, set, reset, page, setPage } = useFilters({ provider: "", service: "", is_commission: "" });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<FeeSchedule | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const query = { ...filters, page, page_size: 25 };
  const { data, loading, error, reload } = useApi(() => listFeeSchedules(query), `fee-schedules:${JSON.stringify(query)}`);

  const columns: Column<FeeSchedule>[] = [
    { key: "provider", header: "Provider", className: "font-bold text-primary" },
    { key: "service", header: "Service", render: (f) => labelize(f.service) },
    { key: "rate", header: "Rate", render: (f) => <span className="tabular-nums">{describeRate(f)}</span> },
    { key: "biller_match", header: "Billers", render: (f) => f.biller_match || <span className="text-outline">All</span> },
    { key: "band", header: "Amount band", render: (f) => <span className="tabular-nums">{describeBand(f)}</span> },
    { key: "vat_rate", header: "VAT", align: "right", render: (f) => (Number(f.vat_rate) ? `${Number(f.vat_rate)}%` : "—") },
    { key: "is_commission", header: "Paid to", render: (f) => (f.is_commission ? <Tag tone="green">Us (commission)</Tag> : <Tag tone="grey">Provider</Tag>) },
    {
      key: "effective",
      header: "Effective",
      className: "whitespace-nowrap",
      render: (f) => {
        const ended = f.effective_to && new Date(f.effective_to) <= new Date();
        return (
          <div>
            <p>{formatDateTime(f.effective_from)}</p>
            <p className="text-[12px] text-outline">{f.effective_to ? `to ${formatDateTime(f.effective_to)}` : "open-ended"}</p>
            {ended && <Tag tone="grey">Ended</Tag>}
          </div>
        );
      },
    },
    { key: "note", header: "Note", render: (f) => f.note || "—" },
    { key: "actions", header: "", align: "right", render: (f) => <button className={btnLink} onClick={() => setEditing(f)}>Edit</button> },
  ];

  return (
    <>
      <PageHeader
        crumbs={["Finance audit", "Fee schedules"]}
        title="Provider fee schedules"
        description="The rates used when a provider's actual fee isn't known. A rate change is a new row; existing rows can only be ended or annotated."
        actions={
          <button className={btnPrimary} onClick={() => setCreating(true)}>
            <Icon name="add" className="text-[18px]" /> New rate
          </button>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <SelectField label="Provider" value={filters.provider} onChange={(v) => set("provider", v)} options={PROVIDERS} className="w-36" />
        <SelectField label="Service" value={filters.service} onChange={(v) => set("service", v)} options={CHANNELS} />
        <SelectField label="Commission" value={filters.is_commission} onChange={(v) => set("is_commission", v)} options={BOOL_OPTIONS} className="w-32" />
      </FilterBar>
      <Panel>
        <DataTable columns={columns} rows={data?.data ?? []} rowKey={(f) => f.id} loading={loading} error={error} empty="No fee schedules." />
        <Pager meta={data} onPage={setPage} />
      </Panel>

      {creating && (
        <CreateFeeModal
          onClose={() => setCreating(false)}
          onCreated={(msg) => {
            setCreating(false);
            setNotice({ tone: "success", text: msg });
            reload();
          }}
        />
      )}
      {editing && (
        <EditFeeModal
          fee={editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            setNotice({ tone: "success", text: msg });
            reload();
          }}
        />
      )}
    </>
  );
}

function CreateFeeModal({ onClose, onCreated }: { onClose: () => void; onCreated: (msg: string) => void }) {
  const [f, setF] = useState({
    provider: "",
    service: "",
    fee_type: "flat",
    flat_amount: "",
    percent: "",
    cap: "",
    min_amount: "",
    max_amount: "",
    vat_rate: "",
    effective_from: "",
    biller_match: "",
    note: "",
  });
  const [isCommission, setIsCommission] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upd = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const problems: string[] = [];
  if (!f.provider || !f.service) problems.push("Choose a provider and service.");
  if (f.fee_type === "flat" && !(Number(f.flat_amount) > 0)) problems.push("A flat fee needs an amount.");
  if (f.fee_type !== "flat" && !(Number(f.percent) > 0)) problems.push("A percentage fee needs a percent.");
  if (f.fee_type === "percent_capped" && f.cap === "") problems.push("A capped fee needs a cap.");
  if (f.min_amount && f.max_amount && Number(f.min_amount) > Number(f.max_amount)) problems.push("Band minimum exceeds maximum.");

  const submit = async () => {
    setBusy(true);
    setError(null);
    const body: FeeSchedulePayload = {
      provider: f.provider,
      service: f.service,
      fee_type: f.fee_type,
      is_commission: isCommission,
      ...(f.fee_type === "flat" ? { flat_amount: f.flat_amount } : { percent: f.percent }),
      ...(f.fee_type === "percent_capped" && { cap: f.cap }),
      ...(f.min_amount && { min_amount: f.min_amount }),
      ...(f.max_amount && { max_amount: f.max_amount }),
      ...(f.vat_rate && { vat_rate: f.vat_rate }),
      ...(f.effective_from && { effective_from: localToIso(f.effective_from) }),
      ...(f.biller_match.trim() && { biller_match: f.biller_match.trim() }),
      ...(f.note.trim() && { note: f.note.trim() }),
    };
    try {
      const res = await createFeeSchedule(body);
      onCreated(res.message || "Fee schedule created");
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="New fee rate"
      onClose={onClose}
      wide
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={busy || problems.length > 0} onClick={submit}>{busy ? "Creating…" : "Create rate"}</button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <Alert tone="info">Creating a rate ends the previous open rate for the same provider, service and amount band.</Alert>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Provider">
          <select className={inputCls} value={f.provider} onChange={upd("provider")}>
            <option value="">Choose…</option>
            {PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </Field>
        <Field label="Service">
          <select className={inputCls} value={f.service} onChange={upd("service")}>
            <option value="">Choose…</option>
            {CHANNELS.map((c) => <option key={c} value={c}>{labelize(c)}</option>)}
          </select>
        </Field>
        <Field label="Fee type">
          <select className={inputCls} value={f.fee_type} onChange={upd("fee_type")}>
            {FEE_TYPES.map((t) => <option key={t} value={t}>{labelize(t)}</option>)}
          </select>
        </Field>
        {f.fee_type === "flat" ? (
          <Field label="Flat amount (₦)"><input className={inputCls} inputMode="decimal" value={f.flat_amount} onChange={upd("flat_amount")} /></Field>
        ) : (
          <Field label="Percent" hint="e.g. 1.4 for 1.4%"><input className={inputCls} inputMode="decimal" value={f.percent} onChange={upd("percent")} /></Field>
        )}
        {f.fee_type === "percent_capped" && (
          <Field label="Cap (₦)"><input className={inputCls} inputMode="decimal" value={f.cap} onChange={upd("cap")} /></Field>
        )}
        <Field label="VAT rate" hint="e.g. 7.5"><input className={inputCls} inputMode="decimal" value={f.vat_rate} onChange={upd("vat_rate")} /></Field>
        <Field label="Band min (₦)" hint="Inclusive; empty for none"><input className={inputCls} inputMode="decimal" value={f.min_amount} onChange={upd("min_amount")} /></Field>
        <Field label="Band max (₦)" hint="Inclusive; empty for none"><input className={inputCls} inputMode="decimal" value={f.max_amount} onChange={upd("max_amount")} /></Field>
        <Field label="Effective from" hint="Empty for now"><input className={inputCls} type="datetime-local" value={f.effective_from} onChange={upd("effective_from")} /></Field>
      </div>
      <label className="flex items-center gap-2 text-body-sm">
        <input type="checkbox" checked={isCommission} onChange={(e) => setIsCommission(e.target.checked)} />
        Commission: the provider pays us this amount (e.g. bill commission)
      </label>
      <Field
        label="Billers (optional)"
        hint={'Comma-separated keywords, e.g. "ikeja, ikedc". The rate then applies only to billers whose name contains one of them; empty applies to every other biller.'}
      >
        <input className={inputCls} value={f.biller_match} onChange={upd("biller_match")} placeholder="ikeja, ikedc" />
      </Field>
      <Field label="Note"><input className={inputCls} maxLength={255} value={f.note} onChange={upd("note")} /></Field>
      {problems.length > 0 && (
        <ul className="text-[12px] text-outline list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      )}
    </Modal>
  );
}

function EditFeeModal({ fee, onClose, onSaved }: { fee: FeeSchedule; onClose: () => void; onSaved: (msg: string) => void }) {
  const toLocal = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const [effectiveTo, setEffectiveTo] = useState(toLocal(fee.effective_to));
  const [note, setNote] = useState(fee.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const body: { effective_to?: string | null; note?: string } = {};
  if (effectiveTo !== toLocal(fee.effective_to)) body.effective_to = effectiveTo ? localToIso(effectiveTo) : null;
  if (note !== (fee.note ?? "")) body.note = note;
  const beforeStart = effectiveTo !== "" && new Date(effectiveTo) <= new Date(fee.effective_from);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await updateFeeSchedule(fee.id, body);
      onSaved(res.message || "Fee schedule updated");
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`${fee.provider} · ${labelize(fee.service)}: ${describeRate(fee)}`}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={busy || Object.keys(body).length === 0 || beforeStart} onClick={submit}>
            {busy ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <p className="text-body-sm text-on-surface-variant">
        Only the end date and note can change. To change the rate, create a new rate instead.
      </p>
      <Field label="Effective to" hint={beforeStart ? <span className="text-error">Must be after the start ({formatDateTime(fee.effective_from)})</span> : "Empty for open-ended"}>
        <input className={inputCls} type="datetime-local" value={effectiveTo} onChange={(e) => setEffectiveTo(e.target.value)} />
      </Field>
      <Field label="Note"><input className={inputCls} maxLength={255} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}
