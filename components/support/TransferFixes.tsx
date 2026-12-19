"use client";

/** A bank transfer's stamp duty charges and the status correction (staff_admin_parity_api_contract.md §7). */
import { useRef, useState } from "react";
import { ReasonModal } from "@/components/support/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, DataTable, Field, Panel, Tag, btnSecondary, inputCls, type Column } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { formatCurrency, formatDateTime } from "@/lib/format";
import {
  DISBURSEMENT_STATUSES, LOCKED_DISBURSEMENT_STATUSES, getTransferCharges, setDisbursementStatus, type DisbursementStatus, type TransferCharge,
} from "@/lib/supportApi";
import { useApi } from "@/lib/useApi";

const chargeColumns: Column<TransferCharge>[] = [
  { key: "charge_type", header: "Charge", render: (c) => <Tag tone="grey">{c.charge_type}</Tag> },
  { key: "transaction_id", header: "Record", render: (c) => <span className="font-mono text-[12px]">{c.transaction_id}</span> },
  { key: "narration", header: "Narration", render: (c) => c.narration || "—" },
  { key: "amount", header: "Amount", align: "right", render: (c) => formatCurrency(c.amount) },
  { key: "created_at", header: "When", className: "whitespace-nowrap", render: (c) => formatDateTime(c.created_at) },
];

export function TransferFixes({ transactionId, onStatus }: { transactionId: string; onStatus: (status: string) => void }) {
  const charges = useApi(() => getTransferCharges(transactionId), `transfer-charges:${transactionId}`);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // Only bank transfers have this record. Anything else (404), or no permission (403), shows nothing.
  if (!charges.data) return null;
  const status = charges.data.status;

  return (
    <Panel
      title="Bank transfer record"
      actions={
        <button className={btnSecondary} onClick={() => setEditing(true)}>
          <Icon name="edit" className="text-[16px]" /> Correct status
        </button>
      }
    >
      {note && (
        <div className="p-3">
          <Alert tone="warning" onClose={() => setNote(null)}>{note}</Alert>
        </div>
      )}
      <p className="px-4 pt-3 text-body-sm text-on-surface-variant">
        Status on record: <Tag value={status} />
      </p>
      <p className="px-4 pt-3 text-[10px] font-bold text-outline uppercase">Charges (accounting records, read only)</p>
      <DataTable columns={chargeColumns} rows={charges.data.charges ?? []} rowKey={(c) => c.transaction_id} empty="No charges on this transfer." />
      {editing && (
        <StatusModal
          transactionId={transactionId}
          current={status}
          onClose={() => setEditing(false)}
          onDone={(next, text) => {
            setEditing(false);
            setNote(text);
            onStatus(next);
            charges.reload();
          }}
        />
      )}
    </Panel>
  );
}

function StatusModal({ transactionId, current, onClose, onDone }: {
  transactionId: string;
  current: string;
  onClose: () => void;
  onDone: (status: string, note: string) => void;
}) {
  const [status, setStatus] = useState<DisbursementStatus | "">("");
  const locked = LOCKED_DISBURSEMENT_STATUSES.includes(current);
  const note = useRef("");
  return (
    <ReasonModal
      title={`Correct the status of ${transactionId}`}
      button="Change status"
      danger
      ready={!!status && status !== current}
      effect={
        <>
          <p>
            <b>This changes the record only. No money moves.</b> After marking a transfer failed, refund the customer separately.
          </p>
          {locked && <p>This transfer is already {current}. Only the owner or the superadmin can change it now.</p>}
        </>
      }
      failure={(err) =>
        err instanceof ApiError && err.status === 403
          ? locked
            ? `Only the owner or the superadmin can change a ${current} transfer.`
            : "You don't have permission to change transfer statuses."
          : err instanceof Error
            ? err.message
            : "Couldn't change the status"
      }
      onSubmit={async (reason) => {
        if (!status) return "";
        const res = await setDisbursementStatus(transactionId, status, reason);
        note.current = res.data?.note || "";
        return res.message || `Status changed to ${status}`;
      }}
      onClose={onClose}
      onDone={(message) => {
        if (status) onDone(status, note.current ? `${message}. ${note.current}` : message);
      }}
    >
      <Field label="New status" hint={`Now: ${current}`}>
        <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as DisbursementStatus)}>
          <option value="">Choose…</option>
          {DISBURSEMENT_STATUSES.filter((s) => s !== current).map((s) => (
            <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
          ))}
        </select>
      </Field>
    </ReasonModal>
  );
}
