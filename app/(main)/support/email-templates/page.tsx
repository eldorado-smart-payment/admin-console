"use client";

import { useState } from "react";
import { forbidden, NoAccess } from "@/components/cards/parts";
import { confirmDelete, writeError } from "@/components/support/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, Field, FilterBar, Modal, NoticeBar, PageHeader, Pager, Panel, SearchField, btnDanger, btnPrimary, btnSecondary, inputCls,
  type Column, type Notice,
} from "@/components/ui/kit";
import { formatDateTime } from "@/lib/format";
import { createEmailTemplate, deleteEmailTemplate, listEmailTemplates, updateEmailTemplate, type EmailTemplate } from "@/lib/supportApi";
import { useApi, useFilters } from "@/lib/useApi";

const columns: Column<EmailTemplate>[] = [
  { key: "name", header: "Template", render: (t) => <span className="font-bold text-primary font-mono text-[12px]">{t.name}</span> },
  { key: "size", header: "Size", align: "right", render: (t) => `${(t.body?.length ?? 0).toLocaleString()} characters` },
  { key: "updated_at", header: "Updated", className: "whitespace-nowrap", render: (t) => formatDateTime(t.updated_at ?? t.created_at) },
];

export default function EmailTemplatesPage() {
  const { filters, set, reset, page, setPage } = useFilters({ search: "" });
  const query = { ...filters, page, page_size: 25 };
  const list = useApi(() => listEmailTemplates(query), `email-templates:${JSON.stringify(query)}`);
  const [editing, setEditing] = useState<EmailTemplate | "new" | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  if (forbidden(list.error) && !list.data) return <NoAccess what="Email templates" permission="misc.view_emailtemplate" />;

  return (
    <>
      <PageHeader
        crumbs={["Support", "Email templates"]}
        title="Email templates"
        description="The HTML emails the system sends. The code looks templates up by name, so renaming one can stop an email from sending."
        actions={
          <button className={btnPrimary} onClick={() => setEditing("new")}>
            <Icon name="add" className="text-[18px]" /> New template
          </button>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Name or text in the email" />
      </FilterBar>
      <Panel>
        <DataTable columns={columns} rows={list.data?.data ?? []} rowKey={(t) => t.id} loading={list.loading} error={list.error} empty="No templates match." onRowClick={setEditing} />
        <Pager meta={list.data} onPage={setPage} />
      </Panel>
      {editing && (
        <TemplateModal
          template={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={(text) => {
            setEditing(null);
            setNotice({ tone: "success", text });
            list.reload();
          }}
        />
      )}
    </>
  );
}

function TemplateModal({ template, onClose, onDone }: { template: EmailTemplate | null; onClose: () => void; onDone: (text: string) => void }) {
  const [name, setName] = useState(template?.name ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [view, setView] = useState<"edit" | "preview">(template ? "preview" : "edit");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const renamed = !!template && name.trim() !== template.name;
  const ready = name.trim() && body.trim() && (!template || renamed || body !== template.body);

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

  const save = () => {
    const input = { name: name.trim(), body };
    run(() => (template ? updateEmailTemplate(template.id, input) : createEmailTemplate(input)), template ? "Template saved" : "Template added", "Couldn't save the template");
  };
  const remove = () => {
    if (template && confirmDelete(`the “${template.name}” template`)) run(() => deleteEmailTemplate(template.id), "Template deleted", "Couldn't delete the template");
  };

  return (
    <Modal
      title={template ? template.name : "New email template"}
      onClose={busy ? () => {} : onClose}
      wide
      footer={
        <>
          {template && <button className={`${btnDanger} mr-auto`} onClick={remove} disabled={busy}>Delete</button>}
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={busy || !ready}>{busy ? "Saving…" : template ? "Save" : "Add template"}</button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Name" hint={renamed ? <span className="text-[#7a5900]">The code finds templates by name. Check nothing still uses “{template?.name}”.</span> : undefined}>
        <input className={`${inputCls} font-mono`} value={name} onChange={(e) => setName(e.target.value)} disabled={busy} />
      </Field>
      <div className="flex gap-1" role="tablist">
        {(["edit", "preview"] as const).map((v) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            className={`px-3 py-1 rounded-full text-[12px] font-bold ${view === v ? "bg-primary text-on-primary" : "bg-surface-container text-on-surface-variant"}`}
            onClick={() => setView(v)}
          >
            {v === "edit" ? "HTML" : "Preview"}
          </button>
        ))}
      </div>
      {view === "edit" ? (
        <textarea
          aria-label="HTML"
          className={`${inputCls} min-h-[24rem] font-mono text-[12px]`}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          disabled={busy}
          spellCheck={false}
        />
      ) : (
        // sandbox="" : the template's own scripts and links can't run or act as the console.
        <iframe title="Email preview" sandbox="" srcDoc={body} className="w-full h-[28rem] rounded-lg border border-outline-variant bg-white" />
      )}
    </Modal>
  );
}
