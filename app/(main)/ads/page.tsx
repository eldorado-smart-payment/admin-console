"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { BannerForm } from "@/components/ads/BannerForm";
import { BannerImage, BannerStateTag, STATE_LABEL, forbidden } from "@/components/ads/parts";
import { Chips } from "@/components/hubs/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, FilterBar, Loading, Modal, NoticeBar, PageHeader, Pager, Panel, SearchField, SelectField, btnDanger, btnPrimary, btnSecondary, type Notice,
} from "@/components/ui/kit";
import { errorMessage, formatCount, formatDateTime } from "@/lib/format";
import {
  BANNER_STATES, bannerState, deleteBanner, listAllBannerCategories, listBanners, updateBanner, type Banner,
} from "@/lib/adsApi";
import { useApi, useFilters } from "@/lib/useApi";

export default function AdsBannersPage() {
  return (
    <Suspense fallback={<Loading label="Loading banners..." />}>
      <Banners />
    </Suspense>
  );
}

type Editing = { banner: Banner | null; hint?: string } | null;

function Banners() {
  const params = useSearchParams();
  const { filters, set, reset, page, setPage } = useFilters({ state: "", category: params?.get("category") ?? "", entry_screen: "", search: "" });
  const query = { ...filters, page };
  const list = useApi(() => listBanners(query), `ad-banners:${JSON.stringify(query)}`);
  const cats = useApi(() => listAllBannerCategories(), "ad-banner-categories:all");
  const [now] = useState(() => Date.now());
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<Banner | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const categories = cats.data ?? [];
  const banners = list.data?.data ?? [];
  const screens = [...new Set(banners.map((b) => b.entry_screen ?? "").filter(Boolean))];
  const noAccess = forbidden(list.error) || /permission/i.test(list.error ?? "");

  const toggle = async (b: Banner) => {
    const state = bannerState(b, now);
    // Turning an ended banner back on needs a future end date: open the form for that.
    if (!b.is_active && state === "expired") {
      setEditing({ banner: { ...b, is_active: true }, hint: "This banner has ended. Choose a new end date in the future to turn it back on." });
      return;
    }
    setBusyId(b.id);
    try {
      const res = await updateBanner(b.id, { is_active: !b.is_active });
      setNotice({ tone: "success", text: `“${b.title}” ${res.data.is_active ? "turned on" : "switched off"}.` });
      list.reload();
    } catch (err) {
      setNotice({ tone: "error", text: forbidden(err) ? "You don't have permission to edit banners." : errorMessage(err, "Couldn't update the banner") });
    }
    setBusyId(null);
  };

  return (
    <>
      <PageHeader
        crumbs={["Ads banners"]}
        title="Ads banners"
        description="The promotional banners the app shows, by screen and date. Changes reach the app straight away."
        actions={
          <button className={btnPrimary} disabled={!categories.length} onClick={() => setEditing({ banner: null })} title={categories.length ? undefined : "Create a category first"}>
            <Icon name="add" className="text-[16px]" /> New banner
          </button>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {cats.data && !categories.length && (
        <Alert tone="info">
          Banners belong to a category. <Link href="/ads/categories" className="font-bold text-secondary hover:underline">Create a category</Link> first.
        </Alert>
      )}

      <FilterBar onReset={reset}>
        <Chips
          label="State"
          value={filters.state}
          onChange={(v) => set("state", v)}
          options={[{ value: "", label: "All" }, ...BANNER_STATES.map((s) => ({ value: s, label: STATE_LABEL[s] }))]}
        />
        <SelectField label="Category" value={filters.category} onChange={(v) => set("category", v)} options={categories.map((c) => ({ value: c.id, label: c.name }))} />
        <SearchField label="Screen" value={filters.entry_screen} onChange={(v) => set("entry_screen", v)} placeholder="e.g. home" className="w-36" />
        <SearchField label="Title" value={filters.search} onChange={(v) => set("search", v)} placeholder="Contains…" className="w-56" />
      </FilterBar>

      {noAccess ? (
        <Alert tone="info">Ads banners need the <b>view banner</b> permission. Ask a superadmin to grant it.</Alert>
      ) : list.error && !list.data ? (
        <Alert tone="error">{list.error}</Alert>
      ) : !list.data ? (
        <Loading label="Loading banners..." />
      ) : (
        <Panel title={`${formatCount(list.data.count)} banner${list.data.count === 1 ? "" : "s"}`}>
          {banners.length === 0 ? (
            <p className="p-8 text-center text-body-sm text-on-surface-variant">No banners match.</p>
          ) : (
            <ul className={`grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3 ${list.loading ? "opacity-60" : ""}`}>
              {banners.map((b) => (
                <BannerCard
                  key={b.id}
                  b={b}
                  now={now}
                  busy={busyId === b.id}
                  onEdit={() => setEditing({ banner: b })}
                  onToggle={() => toggle(b)}
                  onDelete={() => setDeleting(b)}
                />
              ))}
            </ul>
          )}
          <Pager meta={list.data} onPage={setPage} />
        </Panel>
      )}

      {editing && (
        <BannerForm
          banner={editing.banner}
          hint={editing.hint}
          categories={categories}
          screens={screens}
          onClose={() => setEditing(null)}
          onSaved={(b, message) => {
            setEditing(null);
            setNotice({ tone: "success", text: `${message}: “${b.title}”.` });
            list.reload();
            cats.reload();
          }}
        />
      )}
      {deleting && (
        <DeleteBanner
          banner={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(message) => {
            setDeleting(null);
            setNotice({ tone: "success", text: `${message}: “${deleting.title}”.` });
            list.reload();
            cats.reload();
          }}
        />
      )}
    </>
  );
}

function BannerCard({ b, now, busy, onEdit, onToggle, onDelete }: {
  b: Banner;
  now: number;
  busy: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const state = bannerState(b, now);
  return (
    <li className="rounded-xl border border-outline-variant bg-white overflow-hidden flex flex-col">
      <BannerImage src={b.image_url} alt={b.title} className="w-full aspect-[358/140]" />
      <div className="p-3 flex-1 space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <p className="font-bold text-primary leading-snug">{b.title}</p>
          <BannerStateTag state={state} />
        </div>
        <p className="text-[12px] text-on-surface-variant">
          {b.category.name}
          {b.entry_screen ? <> · screen <b>{b.entry_screen}</b></> : " · any screen"}
        </p>
        <p className="text-[12px] text-on-surface-variant tabular-nums">
          {formatDateTime(b.start_date)} → {formatDateTime(b.end_date)}
        </p>
        {b.link_url && (
          <a href={b.link_url} target="_blank" rel="noopener noreferrer" className="block text-[12px] text-secondary font-bold hover:underline truncate" title={b.link_url}>
            {b.link_url}
          </a>
        )}
      </div>
      <div className="flex border-t border-outline-variant divide-x divide-outline-variant text-[12px] font-bold">
        <button type="button" className="flex-1 py-2 hover:bg-surface-container-low inline-flex items-center justify-center gap-1" onClick={onEdit}>
          <Icon name="edit" className="text-[15px]" /> Edit
        </button>
        <button type="button" className="flex-1 py-2 hover:bg-surface-container-low inline-flex items-center justify-center gap-1 disabled:opacity-50" disabled={busy} onClick={onToggle}>
          <Icon name={b.is_active ? "visibility_off" : "visibility"} className="text-[15px]" /> {busy ? "Saving…" : b.is_active ? "Switch off" : "Turn on"}
        </button>
        <button type="button" className="flex-1 py-2 hover:bg-error-container text-error inline-flex items-center justify-center gap-1" onClick={onDelete}>
          <Icon name="delete" className="text-[15px]" /> Delete
        </button>
      </div>
    </li>
  );
}

function DeleteBanner({ banner, onClose, onDeleted }: { banner: Banner; onClose: () => void; onDeleted: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await deleteBanner(banner.id);
      onDeleted(res.message || "Banner deleted");
    } catch (err) {
      setError(forbidden(err) ? "You don't have permission to delete banners." : errorMessage(err, "Couldn't delete the banner"));
    }
    setBusy(false);
  };
  return (
    <Modal
      title="Delete banner?"
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={btnDanger} onClick={remove} disabled={busy}>{busy ? "Deleting…" : "Delete"}</button>
        </>
      }
    >
      <div className="space-y-3 text-body-sm">
        {error && <Alert tone="error">{error}</Alert>}
        <BannerImage src={banner.image_url} alt={banner.title} className="w-full aspect-[358/140] rounded-lg" />
        <p>
          <b>{banner.title}</b> will be removed from the app straight away. This can&apos;t be undone; to hide it for now, switch it off instead.
        </p>
      </div>
    </Modal>
  );
}
