"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, DetailGrid, Field, JsonBlock, Loading, Modal, Tag, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { errorMessage, formatDateTime, formatMoney, labelize } from "@/lib/format";
import { getException, resolveException, type ReconException } from "@/lib/staffApi";
import { useApi } from "@/lib/useApi";

type Resolve = (id: number, body: { status: "resolved" | "ignored"; resolution_note: string }) => Promise<{ data: ReconException }>;

/**
 * GET exceptions/{id}/ plus POST exceptions/{id}/resolve/ (§12).
 *
 * The bill payment audit passes `initial` (from its list, since it has no
 * detail endpoint), its own `resolve`, and `entryHref` so that users with only
 * the bill audit permissions never call the general finance audit endpoints.
 */
export function ExceptionModal({
  id,
  initial,
  resolve = resolveException,
  entryHref = (entry) => `/finance/journal/${entry}`,
  onClose,
  onResolved,
}: {
  id: number;
  initial?: ReconException;
  resolve?: Resolve;
  entryHref?: (entryId: number) => string;
  onClose: () => void;
  onResolved?: (x: ReconException) => void;
}) {
  const fetched = useApi(() => getException(id), initial ? null : `exception:${id}`);
  const [updated, setUpdated] = useState<ReconException | null>(null);
  const x = updated ?? fetched.data ?? initial ?? null;
  const { error } = fetched;
  const [status, setStatus] = useState<"resolved" | "ignored">("resolved");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const submit = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const res = await resolve(id, { status, resolution_note: note.trim() });
      setUpdated(res.data);
      onResolved?.(res.data);
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const open = x?.status === "open";

  return (
    <Modal
      title={x ? <span className="flex items-center gap-2">{labelize(x.type)} <Tag value={x.status} /></span> : "Exception"}
      onClose={onClose}
      wide
      footer={
        open ? (
          <>
            <button className={btnSecondary} onClick={onClose}>Cancel</button>
            <button className={btnPrimary} disabled={saving || !note.trim()} onClick={submit}>
              {saving ? "Saving…" : status === "resolved" ? "Mark resolved" : "Ignore"}
            </button>
          </>
        ) : (
          <button className={btnSecondary} onClick={onClose}>Close</button>
        )
      }
    >
      {error && !x ? (
        <Alert tone="error">{error}</Alert>
      ) : !x ? (
        <Loading />
      ) : (
        <>
          <div className="-m-4">
            <DetailGrid
              items={[
                { label: "Provider", value: x.provider },
                { label: "Reference", value: <span className="font-mono text-[12px]">{x.reference || "—"}</span> },
                {
                  label: "Journal entry",
                  value: x.entry ? (
                    <Link className="text-secondary font-bold hover:underline" href={entryHref(x.entry)}>
                      {x.entry_reference || `#${x.entry}`}
                    </Link>
                  ) : "—",
                },
                { label: "Expected", value: formatMoney(x.expected) },
                { label: "Actual", value: formatMoney(x.actual) },
                { label: "Variance", value: formatMoney(x.variance) },
                { label: "Raised", value: formatDateTime(x.created_at) },
                { label: "Settlement line", value: x.line ? `#${x.line}` : "—" },
                ...(x.status !== "open"
                  ? [
                      { label: "Closed by", value: x.resolved_by_email ?? "—" },
                      { label: "Closed at", value: formatDateTime(x.resolved_at) },
                    ]
                  : []),
              ]}
            />
          </div>
          {x.status !== "open" && x.resolution_note && (
            <div>
              <p className="text-[10px] font-bold text-outline uppercase">Resolution note</p>
              <p className="text-body-sm whitespace-pre-wrap">{x.resolution_note}</p>
            </div>
          )}
          {Object.keys(x.detail ?? {}).length > 0 && (
            <div className="-mx-4">
              <p className="px-4 text-[10px] font-bold text-outline uppercase">Detail</p>
              <JsonBlock value={x.detail} />
            </div>
          )}
          {open && (
            <div className="border-t border-outline-variant pt-3 space-y-3">
              {saveError && <Alert tone="error">{saveError}</Alert>}
              <Field label="Outcome">
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-1.5 text-body-sm">
                    <input type="radio" checked={status === "resolved"} onChange={() => setStatus("resolved")} /> Resolved
                  </label>
                  <label className="flex items-center gap-1.5 text-body-sm">
                    <input type="radio" checked={status === "ignored"} onChange={() => setStatus("ignored")} /> Ignored
                  </label>
                </div>
              </Field>
              <Field label="Resolution note (required)">
                <textarea className={`${inputCls} min-h-20`} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
