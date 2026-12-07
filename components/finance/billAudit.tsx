"use client";

/**
 * Shared pieces for the bill payment audit (§8, `finance-audit/bills/…`).
 * These pages call only the `bills/` endpoints, so staff with just the bill
 * audit permissions can use them.
 */
import Link from "next/link";
import { useState } from "react";
import { PeriodPicker } from "@/components/finance/Report";
import {
  Alert, Field, Modal, SearchField, SelectField, TextField, btnPrimary, btnSecondary, type Column,
} from "@/components/ui/kit";
import { errorMessage, formatCount, formatMoney, formatPercent, labelize } from "@/lib/format";
import {
  BILLER_TYPES, BILL_PROVIDERS, listBillerTypes, pullBillSettlements, type BillAuditEntry, type BillAuditRow,
} from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

export const billHref = (id: number | string) => `/finance/bill-audit/transactions/${id}`;

/** Biller type options, labelled by the server when it answers. */
export function useBillerTypeOptions() {
  const { data } = useApi(listBillerTypes, "bill-audit:biller-types");
  return data ?? BILLER_TYPES.map((v) => ({ value: v, label: labelize(v.toLowerCase()) }));
}

export type BillFilterValues = { from: string; to: string; provider: string; biller_type: string; biller: string };

/** from, to, provider, biller_type and biller: the query every bill audit report takes. */
export function BillFilterFields<F extends BillFilterValues>({ filters, set }: {
  filters: F;
  set: (key: keyof BillFilterValues, value: string) => void;
}) {
  const types = useBillerTypeOptions();
  return (
    <>
      <PeriodPicker from={filters.from} to={filters.to} onChange={(r) => { set("from", r.from); set("to", r.to); }} />
      <SelectField label="Provider" value={filters.provider} onChange={(v) => set("provider", v)} options={BILL_PROVIDERS} className="w-36" />
      <SelectField label="Biller type" value={filters.biller_type} onChange={(v) => set("biller_type", v)} options={types} />
      <SearchField label="Biller" value={filters.biller} onChange={(v) => set("biller", v)} placeholder="Name contains, e.g. IKEDC" />
    </>
  );
}

const DIM_LABEL = { provider: "Provider", category: "Biller type", biller: "Biller" } as const;

const money = (key: keyof BillAuditRow, header: string, bold = false): Column<BillAuditRow> => ({
  key,
  header,
  align: "right",
  className: `tabular-nums whitespace-nowrap ${bold ? "font-bold" : ""}`,
  render: (r) => <span className={bold && Number(r[key]) < 0 ? "text-error" : ""}>{formatMoney(r[key])}</span>,
});

const rate = (key: keyof BillAuditRow, header: string): Column<BillAuditRow> => ({
  key,
  header,
  align: "right",
  className: "tabular-nums whitespace-nowrap",
  render: (r) => formatPercent(r[key]),
});

/** The headline columns of a bill audit row, after the given dimension columns. */
export function billRowColumns(dims: (keyof typeof DIM_LABEL)[]): Column<BillAuditRow>[] {
  return [
    ...dims.map((d) => ({
      key: d,
      header: DIM_LABEL[d],
      className: "font-bold text-primary whitespace-nowrap",
      render: (r: BillAuditRow) => r[d] || "—",
    })),
    { key: "count", header: "Bills", align: "right", className: "tabular-nums", render: (r) => formatCount(r.count) },
    money("total_spent", "Total spent"),
    money("revenue", "Revenue"),
    money("provider_cost", "Provider cost"),
    money("cashback_cost", "Cashback"),
    money("net_profit", "Net profit", true),
    rate("net_margin_rate", "Net margin"),
    rate("commission_rate", "Commission"),
    rate("failure_rate", "Failure rate"),
    money("average_bill", "Average bill"),
    {
      key: "unsettled",
      header: "Unsettled",
      align: "right",
      className: "tabular-nums whitespace-nowrap",
      render: (r) => (
        <span className={r.unsettled_count > 0 ? "text-[#EF6C00] font-bold" : ""}>
          {formatCount(r.unsettled_count)}
          <span className="block text-[10px] text-outline font-normal">{formatMoney(r.unsettled_amount)}</span>
        </span>
      ),
    },
    {
      key: "failed",
      header: "Failed",
      align: "right",
      className: "tabular-nums whitespace-nowrap",
      render: (r) => (
        <span>
          {formatCount(r.failed_count)}
          <span className="block text-[10px] text-outline">{formatMoney(r.failed_amount)}</span>
        </span>
      ),
    },
  ];
}

export function BillRefCell({ entry }: { entry: Pick<BillAuditEntry, "id" | "our_reference" | "provider_reference"> }) {
  return (
    <div className="font-mono text-[12px]">
      <Link href={billHref(entry.id)} className="text-primary font-bold hover:underline" onClick={(e) => e.stopPropagation()}>
        {entry.our_reference || `#${entry.id}`}
      </Link>
      {entry.provider_reference && (
        <p className="text-outline truncate max-w-55" title={entry.provider_reference}>{entry.provider_reference}</p>
      )}
    </div>
  );
}

/** POST bills/pull/: queue the settlement pull and reconciliation for bill providers. */
export function PullBillSettlementsModal({ onClose, onQueued }: {
  onClose: () => void;
  onQueued: (text: string) => void;
}) {
  const [date, setDate] = useState("");
  const [providers, setProviders] = useState<string[]>([...BILL_PROVIDERS]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (p: string) => setProviders((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await pullBillSettlements({ settlement_date: date || undefined, providers });
      const d = res.data;
      onQueued(`Settlement pull queued for ${d.providers.join(" and ")} on ${d.settlement_date} (task ${d.task_id}). Refresh in a few minutes to see the results.`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Pull bill settlements"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={busy || providers.length === 0} onClick={submit}>
            {busy ? "Queueing…" : "Queue pull"}
          </button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <p className="text-body-sm text-on-surface-variant">
        Fetches each provider&apos;s settlement report for the day and reconciles it against our bill payments.
        It runs in the background.
      </p>
      <TextField label="Settlement date" type="date" value={date} onChange={setDate} className="w-full sm:w-48" />
      <p className="text-[11px] text-outline -mt-2">Leave empty for yesterday.</p>
      <Field label="Providers">
        <div className="flex flex-wrap gap-4">
          {BILL_PROVIDERS.map((p) => (
            <label key={p} className="flex items-center gap-1.5 text-body-sm">
              <input type="checkbox" checked={providers.includes(p)} onChange={() => toggle(p)} /> {p}
            </label>
          ))}
        </div>
      </Field>
    </Modal>
  );
}
