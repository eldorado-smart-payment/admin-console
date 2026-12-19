"use client";

import { useState } from "react";
import { forbidden, NoAccess } from "@/components/cards/parts";
import { confirmDelete, writeError } from "@/components/support/parts";
import {
  Alert, DataTable, DetailGrid, Field, FilterBar, Modal, NoticeBar, PageHeader, Pager, Panel, SearchField, SelectField, Tag, TextField,
  btnDanger, btnPrimary, btnSecondary, inputCls, type Column, type Notice,
} from "@/components/ui/kit";
import { formatDateTime } from "@/lib/format";
import {
  CONTACT_STATUSES, contactStatus, deleteContactMessage, listContactMessages, updateContactMessage, type ContactMessage, type ContactStatus,
} from "@/lib/supportApi";
import { useApi, useFilters } from "@/lib/useApi";

const STATUS_TONE: Record<ContactStatus, "blue" | "amber" | "grey" | "green"> = { new: "blue", pending: "amber", contacted: "grey", resolved: "green" };
const STATUS_LABEL: Record<ContactStatus, string> = { new: "New", pending: "Pending", contacted: "Contacted", resolved: "Resolved" };

function StatusTag({ status }: { status: ContactStatus }) {
  return <Tag tone={STATUS_TONE[status] ?? "grey"}>{STATUS_LABEL[status] ?? status}</Tag>;
}

const sender = (m: ContactMessage) => m.full_name || m.name || m.email || "—";
const sentAt = (m: ContactMessage) => m.created_at ?? m.date_created ?? null;

const columns: Column<ContactMessage>[] = [
  {
    key: "from",
    header: "From",
    render: (m) => (
      <div>
        <p className="font-bold text-primary">{sender(m)}</p>
        {m.email && m.email !== sender(m) && <p className="text-[12px] text-outline">{m.email}</p>}
      </div>
    ),
  },
  { key: "message", header: "Message", render: (m) => <p className="max-w-[28rem] truncate">{m.subject ? <b>{m.subject}: </b> : null}{m.message}</p> },
  { key: "status", header: "Status", render: (m) => <StatusTag status={m.status ?? contactStatus(m)} /> },
  { key: "sent", header: "Sent", className: "whitespace-nowrap", render: (m) => formatDateTime(sentAt(m)) },
];

export default function ContactMessagesPage() {
  const { filters, set, reset, page, setPage } = useFilters({ search: "", status: "", start_date: "", end_date: "" });
  const query = { ...filters, page, page_size: 25 };
  const list = useApi(() => listContactMessages(query), `contact-messages:${JSON.stringify(query)}`);
  const [open, setOpen] = useState<ContactMessage | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  if (forbidden(list.error) && !list.data) return <NoAccess what="Contact messages" permission="contacts.view_contactus" />;

  return (
    <>
      <PageHeader crumbs={["Support", "Contact messages"]} title="Contact messages" description="Messages customers send from the app's “Contact us” form." />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Name, email or message" />
        <SelectField label="Status" value={filters.status} onChange={(v) => set("status", v)} options={CONTACT_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} className="w-36" />
        <TextField label="From" type="date" value={filters.start_date} onChange={(v) => set("start_date", v)} className="w-40" />
        <TextField label="To" type="date" value={filters.end_date} onChange={(v) => set("end_date", v)} className="w-40" />
      </FilterBar>
      <Panel>
        <DataTable
          columns={columns}
          rows={list.data?.data ?? []}
          rowKey={(m) => m.id}
          loading={list.loading}
          error={list.error}
          empty="No messages match these filters."
          onRowClick={setOpen}
        />
        <Pager meta={list.data} onPage={setPage} />
      </Panel>
      {open && (
        <MessageModal
          message={open}
          onClose={() => setOpen(null)}
          onDone={(text) => {
            setOpen(null);
            setNotice({ tone: "success", text });
            list.reload();
          }}
        />
      )}
    </>
  );
}

function MessageModal({ message: m, onClose, onDone }: { message: ContactMessage; onClose: () => void; onDone: (text: string) => void }) {
  const [flags, setFlags] = useState({ is_pending: m.is_pending, is_contacted: m.is_contacted, issue_resolved: m.issue_resolved });
  const [comments, setComments] = useState(m.staff_comments ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed =
    flags.is_pending !== m.is_pending || flags.is_contacted !== m.is_contacted || flags.issue_resolved !== m.issue_resolved || comments !== (m.staff_comments ?? "");

  const run = async (action: () => Promise<unknown>, success: string, fallback: string) => {
    setBusy(true);
    setError(null);
    let ok = false;
    let err: unknown = null;
    try {
      await action();
      ok = true;
    } catch (e) {
      err = e;
    }
    setBusy(false);
    if (ok) onDone(success);
    else setError(writeError(err, fallback));
  };

  const save = () => run(() => updateContactMessage(m.id, { ...flags, staff_comments: comments }), "Message updated", "Couldn't save the message");
  const remove = () => {
    if (confirmDelete("this message")) run(() => deleteContactMessage(m.id), "Message deleted", "Couldn't delete the message");
  };
  const flag = (key: keyof typeof flags, label: string, hint: string) => (
    <label className="flex items-start gap-2 text-body-sm">
      <input type="checkbox" className="mt-0.5" checked={flags[key]} onChange={(e) => setFlags({ ...flags, [key]: e.target.checked })} disabled={busy} />
      <span>
        <b>{label}</b> <span className="text-outline">{hint}</span>
      </span>
    </label>
  );

  return (
    <Modal
      title={`Message from ${sender(m)}`}
      onClose={busy ? () => {} : onClose}
      wide
      footer={
        <>
          <button className={`${btnDanger} mr-auto`} onClick={remove} disabled={busy}>Delete</button>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Close</button>
          <button className={btnPrimary} onClick={save} disabled={busy || !changed}>{busy ? "Saving…" : "Save"}</button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <DetailGrid
        items={[
          { label: "Name", value: m.full_name || m.name || "—" },
          { label: "Email", value: m.email ? <a className="text-secondary font-bold hover:underline" href={`mailto:${m.email}`}>{m.email}</a> : "—" },
          { label: "Phone", value: m.phone_number || "—" },
          { label: "Sent", value: formatDateTime(sentAt(m)) },
          { label: "Status", value: <StatusTag status={contactStatus(flags)} /> },
        ]}
      />
      <div>
        <p className="text-[10px] font-bold text-outline uppercase mb-1">{m.subject || "Message"}</p>
        <p className="whitespace-pre-wrap break-words rounded-lg bg-surface-container-low p-3 text-body-sm">{m.message}</p>
      </div>
      <div className="space-y-2">
        <p className="text-[10px] font-bold text-outline uppercase">Follow-up</p>
        {flag("is_pending", "Pending", "we're looking into it")}
        {flag("is_contacted", "Contacted", "we've replied to the customer")}
        {flag("issue_resolved", "Resolved", "nothing left to do")}
      </div>
      <Field label="Staff comments" hint="Only staff see these.">
        <textarea className={`${inputCls} min-h-20`} value={comments} onChange={(e) => setComments(e.target.value)} disabled={busy} />
      </Field>
    </Modal>
  );
}
