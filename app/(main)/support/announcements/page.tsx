"use client";

import { useState } from "react";
import { forbidden, NoAccess } from "@/components/cards/parts";
import { confirmDelete, writeError } from "@/components/support/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, BOOL_OPTIONS, DataTable, Field, FilterBar, Modal, NoticeBar, PageHeader, Pager, Panel, SearchField, SelectField, Tag,
  btnDanger, btnPrimary, btnSecondary, inputCls, type Column, type Notice,
} from "@/components/ui/kit";
import { isoToLocalInput, localInputToIso } from "@/lib/adsApi";
import { formatDateTime } from "@/lib/format";
import { createAnnouncement, deleteAnnouncement, listAnnouncements, updateAnnouncement, type Announcement } from "@/lib/supportApi";
import { useApi, useFilters } from "@/lib/useApi";

function LiveTag({ a }: { a: Announcement }) {
  if (a.is_live) return <Tag tone="green">Live</Tag>;
  if (!a.is_published) return <Tag tone="grey">Draft</Tag>;
  return <Tag tone="amber">Expired</Tag>;
}

const columns: Column<Announcement>[] = [
  {
    key: "title",
    header: "Announcement",
    render: (a) => (
      <div className="max-w-[32rem]">
        <p className="font-bold text-primary">{a.title}</p>
        <p className="truncate text-[12px] text-outline">{a.announcement}</p>
      </div>
    ),
  },
  { key: "live", header: "State", render: (a) => <LiveTag a={a} /> },
  { key: "expiration_date", header: "Ends", className: "whitespace-nowrap", render: (a) => formatDateTime(a.expiration_date) },
  { key: "date_created", header: "Created", className: "whitespace-nowrap", render: (a) => formatDateTime(a.date_created) },
];

export default function AnnouncementsPage() {
  const { filters, set, reset, page, setPage } = useFilters({ search: "", is_live: "" });
  const query = { ...filters, page, page_size: 25 };
  const list = useApi(() => listAnnouncements(query), `announcements:${JSON.stringify(query)}`);
  const [editing, setEditing] = useState<Announcement | "new" | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  if (forbidden(list.error) && !list.data) return <NoAccess what="Website announcements" permission="staff.view_webannouncement" />;

  return (
    <>
      <PageHeader
        crumbs={["Support", "Website announcements"]}
        title="Website announcements"
        description="The banner shown across the top of the website. It shows while published and until it ends."
        actions={
          <button className={btnPrimary} onClick={() => setEditing("new")}>
            <Icon name="add" className="text-[18px]" /> New announcement
          </button>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <SearchField value={filters.search} onChange={(v) => set("search", v)} placeholder="Title or text" />
        <SelectField label="Live now" value={filters.is_live} onChange={(v) => set("is_live", v)} options={BOOL_OPTIONS} className="w-28" />
      </FilterBar>
      <Panel>
        <DataTable
          columns={columns}
          rows={list.data?.data ?? []}
          rowKey={(a) => a.id}
          loading={list.loading}
          error={list.error}
          empty="No announcements match these filters."
          onRowClick={setEditing}
        />
        <Pager meta={list.data} onPage={setPage} />
      </Panel>
      {editing && (
        <AnnouncementModal
          item={editing === "new" ? null : editing}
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

function AnnouncementModal({ item, onClose, onDone }: { item: Announcement | null; onClose: () => void; onDone: (text: string) => void }) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [text, setText] = useState(item?.announcement ?? "");
  const [published, setPublished] = useState(item?.is_published ?? false);
  const savedEnds = isoToLocalInput(item?.expiration_date);
  const [ends, setEnds] = useState(savedEnds);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // When the dialog opened: close enough to "now" for checking the end date.
  const [openedAt] = useState(() => Date.now());
  const endsAt = localInputToIso(ends);
  // The end must be in the future when it's set. An expired announcement keeps its end until someone changes it.
  const endsChanged = !item || ends !== savedEnds;
  const endsInPast = endsChanged && !!endsAt && new Date(endsAt).getTime() <= openedAt;
  const ready = title.trim() && text.trim() && endsAt && !endsInPast;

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
    const body = { title: title.trim(), announcement: text.trim(), is_published: published, ...(endsChanged ? { expiration_date: endsAt } : {}) };
    run(() => (item ? updateAnnouncement(item.id, body) : createAnnouncement({ ...body, expiration_date: endsAt })), item ? "Announcement saved" : "Announcement added", "Couldn't save the announcement");
  };
  const remove = () => {
    if (item && confirmDelete("this announcement")) run(() => deleteAnnouncement(item.id), "Announcement deleted", "Couldn't delete the announcement");
  };

  return (
    <Modal
      title={item ? "Edit announcement" : "New announcement"}
      onClose={busy ? () => {} : onClose}
      wide
      footer={
        <>
          {item && <button className={`${btnDanger} mr-auto`} onClick={remove} disabled={busy}>Delete</button>}
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={busy || !ready}>{busy ? "Saving…" : item ? "Save" : "Add announcement"}</button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <Field label="Title">
        <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy} autoFocus />
      </Field>
      <Field label="Announcement">
        <textarea className={`${inputCls} min-h-28`} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
      </Field>
      <Field label="Ends" hint={endsInPast ? <span className="text-error">Pick a time in the future.</span> : "Your local time. It stops showing at this moment."}>
        <input className={inputCls} type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} disabled={busy} />
      </Field>
      <label className="flex items-center gap-2 text-body-sm">
        <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} disabled={busy} />
        <span><b>Published</b> <span className="text-outline">Untick to keep it as a draft.</span></span>
      </label>
    </Modal>
  );
}
