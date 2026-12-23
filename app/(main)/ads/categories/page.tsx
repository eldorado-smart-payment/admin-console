"use client";

import Link from "next/link";
import { useState } from "react";
import { fieldErrors, forbidden } from "@/components/ads/parts";
import { Icon } from "@/components/ui/Icon";
import {
  Alert, DataTable, Field, FilterBar, Modal, NoticeBar, PageHeader, Pager, Panel, SearchField, btnDanger, btnPrimary, btnSecondary, inputCls,
  type Column, type Notice,
} from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import { errorMessage, formatCount, formatDateTime } from "@/lib/format";
import { createBannerCategory, deleteBannerCategory, listBannerCategories, updateBannerCategory, type BannerCategory } from "@/lib/adsApi";
import { useApi, useFilters } from "@/lib/useApi";

export default function BannerCategoriesPage() {
  const { filters, set, reset, page, setPage } = useFilters({ search: "" });
  const query = { ...filters, page };
  const { data, loading, error, status, reload } = useApi(() => listBannerCategories(query), `ad-categories:${JSON.stringify(query)}`);
  const [editing, setEditing] = useState<{ category: BannerCategory | null } | null>(null);
  const [deleting, setDeleting] = useState<BannerCategory | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const columns: Column<BannerCategory>[] = [
    { key: "name", header: "Name", className: "font-bold text-primary", render: (c) => c.name, sortValue: (c) => c.name.toLowerCase() },
    { key: "description", header: "Description", render: (c) => c.description || <span className="text-outline">—</span> },
    {
      key: "banner_count",
      header: "Banners",
      align: "right",
      className: "tabular-nums",
      render: (c) =>
        c.banner_count > 0 ? (
          <Link href={`/ads?category=${c.id}`} className="text-secondary font-bold hover:underline" onClick={(e) => e.stopPropagation()}>
            {formatCount(c.banner_count)}
          </Link>
        ) : (
          <span className="text-outline">0</span>
        ),
      sortValue: (c) => c.banner_count,
    },
    { key: "updated_at", header: "Updated", className: "whitespace-nowrap", render: (c) => formatDateTime(c.updated_at), sortValue: (c) => c.updated_at },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (c) => (
        <div className="flex justify-end gap-3 text-[12px] font-bold whitespace-nowrap">
          <button type="button" className="text-secondary hover:underline" onClick={(e) => { e.stopPropagation(); setEditing({ category: c }); }}>Edit</button>
          <button type="button" className="text-error hover:underline" onClick={(e) => { e.stopPropagation(); setDeleting(c); }}>Delete</button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        crumbs={["Ads banners", "Categories"]}
        title="Banner categories"
        description="Group banners, e.g. Promotions or Announcements. The app can ask for one category's banners."
        actions={
          <button className={btnPrimary} onClick={() => setEditing({ category: null })}>
            <Icon name="add" className="text-[16px]" /> New category
          </button>
        }
      />
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      <FilterBar onReset={reset}>
        <SearchField label="Name" value={filters.search} onChange={(v) => set("search", v)} placeholder="Contains…" className="w-64" />
      </FilterBar>
      {forbidden({ status }) ? (
        <Alert tone="info">Banner categories need the <b>view banner category</b> permission. Ask a superadmin to grant it.</Alert>
      ) : (
        <Panel title={data ? `${formatCount(data.count)} categor${data.count === 1 ? "y" : "ies"}` : "Categories"}>
          <DataTable columns={columns} rows={data?.data ?? []} rowKey={(c) => c.id} loading={loading} error={error} empty="No categories yet." onRowClick={(c) => setEditing({ category: c })} />
          <Pager meta={data} onPage={setPage} />
        </Panel>
      )}

      {editing && (
        <CategoryForm
          category={editing.category}
          onClose={() => setEditing(null)}
          onSaved={(c, message) => {
            setEditing(null);
            setNotice({ tone: "success", text: `${message}: ${c.name}.` });
            reload();
          }}
        />
      )}
      {deleting && (
        <DeleteCategory
          category={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(message) => {
            setNotice({ tone: "success", text: `${message}: ${deleting.name}.` });
            setDeleting(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function CategoryForm({ category, onClose, onSaved }: {
  category: BannerCategory | null;
  onClose: () => void;
  onSaved: (c: BannerCategory, message: string) => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [description, setDescription] = useState(category?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const invalid = !name.trim() || name.trim().length > 255;

  const save = async () => {
    if (invalid) return;
    setBusy(true);
    setError(null);
    setErrors({});
    const body = { name: name.trim(), description: description.trim() || null };
    try {
      const res = category ? await updateBannerCategory(category.id, body) : await createBannerCategory(body);
      onSaved(res.data, res.message || (category ? "Banner category updated" : "Banner category created"));
    } catch (err) {
      const fields = fieldErrors(err);
      setErrors(fields);
      setError(
        forbidden(err)
          ? `You don't have permission to ${category ? "edit" : "create"} categories.`
          : Object.keys(fields).length
            ? null
            : errorMessage(err, "Couldn't save the category"),
      );
    }
    setBusy(false);
  };

  return (
    <Modal
      title={category ? `Edit ${category.name}` : "New category"}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={busy || invalid}>{busy ? "Saving…" : category ? "Save changes" : "Create category"}</button>
        </>
      }
    >
      <div className="space-y-3 text-body-sm">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Name">
          <input
            className={inputCls}
            value={name}
            maxLength={255}
            autoFocus
            onChange={(e) => {
              setName(e.target.value);
              setErrors((x) => ({ ...x, name: "" }));
            }}
            placeholder="Promotions"
          />
          {errors.name && <p className="text-[11px] text-error mt-0.5">{errors.name}</p>}
        </Field>
        <Field label="Description" hint="Optional">
          <textarea className={inputCls} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Seasonal offers" />
          {errors.description && <p className="text-[11px] text-error mt-0.5">{errors.description}</p>}
        </Field>
      </div>
    </Modal>
  );
}

function DeleteCategory({ category, onClose, onDeleted }: { category: BannerCategory; onClose: () => void; onDeleted: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<React.ReactNode>(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await deleteBannerCategory(category.id);
      onDeleted(res.message || "Banner category deleted");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const count = Number((err.body as { errors?: { banner_count?: number } } | null)?.errors?.banner_count ?? category.banner_count);
        setError(
          <>
            {category.name} still has {formatCount(count)} banner{count === 1 ? "" : "s"}.{" "}
            <Link href={`/ads?category=${category.id}`} className="font-bold underline">Delete or move them</Link> first.
          </>,
        );
      } else {
        setError(forbidden(err) ? "You don't have permission to delete categories." : errorMessage(err, "Couldn't delete the category"));
      }
    }
    setBusy(false);
  };
  return (
    <Modal
      title={`Delete ${category.name}?`}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={btnDanger} onClick={remove} disabled={busy || category.banner_count > 0}>{busy ? "Deleting…" : "Delete"}</button>
        </>
      }
    >
      <div className="space-y-3 text-body-sm">
        {error && <Alert tone="error">{error}</Alert>}
        {category.banner_count > 0 ? (
          <Alert tone="warning">
            This category has {formatCount(category.banner_count)} banner{category.banner_count === 1 ? "" : "s"}.{" "}
            <Link href={`/ads?category=${category.id}`} className="font-bold underline">Delete or move them</Link> before deleting it.
          </Alert>
        ) : (
          <p>The category will be deleted. It has no banners.</p>
        )}
      </div>
    </Modal>
  );
}
