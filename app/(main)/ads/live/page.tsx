"use client";

import { useState } from "react";
import { PhonePreview } from "@/components/ads/PhonePreview";
import { BannerImage } from "@/components/ads/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, FilterBar, Loading, PageHeader, Panel, SearchField, SelectField, btnSecondary } from "@/components/ui/kit";
import { formatCount, formatDateTime } from "@/lib/format";
import { listAllBannerCategories, listPublicBanners } from "@/lib/adsApi";
import { useApi, useFilters } from "@/lib/useApi";

/** What the app gets from the public GET /ads/banners/ right now. */
export default function LiveBannersPage() {
  const { filters, set, reset } = useFilters({ entry_screen: "", category: "" });
  const live = useApi(() => listPublicBanners(filters), `ad-public:${JSON.stringify(filters)}`);
  const cats = useApi(() => listAllBannerCategories().catch(() => []), "ad-banner-categories:all-or-empty");
  const [checkedAt, setCheckedAt] = useState(() => new Date().toISOString());
  const refresh = () => {
    setCheckedAt(new Date().toISOString());
    live.reload();
  };
  const banners = live.data ?? [];

  return (
    <>
      <PageHeader
        crumbs={["Ads banners", "Showing in the app"]}
        title="Showing in the app"
        description="Exactly what the app receives now from the public banner list: active banners inside their dates, newest start first."
        actions={
          <button className={btnSecondary} onClick={refresh} disabled={live.loading}>
            <Icon name="refresh" className="text-[16px]" /> {live.loading ? "Checking…" : "Check again"}
          </button>
        }
      />
      <FilterBar onReset={reset}>
        <SearchField label="Screen" value={filters.entry_screen} onChange={(v) => set("entry_screen", v)} placeholder="e.g. home" className="w-40" />
        <SelectField label="Category" value={filters.category} onChange={(v) => set("category", v)} options={(cats.data ?? []).map((c) => ({ value: c.id, label: c.name }))} />
      </FilterBar>

      {live.error && !live.data ? (
        <Alert tone="error">{live.error}</Alert>
      ) : !live.data ? (
        <Loading label="Asking the app's banner list..." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[auto_1fr] items-start">
        <Panel title="In the app" className="lg:sticky lg:top-4">
          <div className={`p-4 ${live.loading ? "opacity-60" : ""}`}>
            <PhonePreview
              key={banners.map((b) => b.id).join()}
              slides={banners}
              width={300}
              fileName={`banners-${filters.entry_screen || "app"}`}
              emptyText={`Nothing showing${filters.entry_screen ? " on this screen" : ""}`}
            />
            <p className="mt-3 text-[11px] text-outline max-w-[300px]">Banners take the space where “Account Setup” shows until the customer finishes setting up their account.</p>
          </div>
        </Panel>
        <Panel
          title={`${formatCount(banners.length)} banner${banners.length === 1 ? "" : "s"} showing${filters.entry_screen ? ` on “${filters.entry_screen}”` : ""}`}
          actions={<span className="text-[11px] text-outline">Checked {formatDateTime(checkedAt)}</span>}
        >
          {banners.length === 0 ? (
            <p className="p-8 text-center text-body-sm text-on-surface-variant">Nothing is showing{filters.entry_screen ? " on this screen" : ""} right now.</p>
          ) : (
            <ol className={`grid gap-4 p-4 sm:grid-cols-2 2xl:grid-cols-3 ${live.loading ? "opacity-60" : ""}`}>
              {banners.map((b, i) => (
                <li key={b.id} className="rounded-xl border border-outline-variant overflow-hidden bg-white">
                  <div className="relative">
                    <BannerImage src={b.image_url} alt={b.title} className="w-full aspect-[358/140]" />
                    <span className="absolute top-2 left-2 rounded-full bg-primary text-on-primary text-[11px] font-bold px-2 py-0.5">#{i + 1}</span>
                  </div>
                  <div className="p-3 space-y-1">
                    <p className="font-bold text-primary">{b.title}</p>
                    <p className="text-[12px] text-on-surface-variant">
                      {b.category.name} · {b.entry_screen ? <>screen <b>{b.entry_screen}</b></> : "any screen"} · until {formatDateTime(b.end_date)}
                    </p>
                    {b.link_url && (
                      <a href={b.link_url} target="_blank" rel="noopener noreferrer" className="block text-[12px] text-secondary font-bold hover:underline truncate">
                        {b.link_url}
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>
        </div>
      )}
      <p className="text-[11px] text-outline">
        The list is cached and cleared whenever a banner or category changes, so edits show here and in the app at once. Banners appear at their start
        date and disappear at their end date on their own; ended banners are switched off within 5 minutes.
      </p>
    </>
  );
}
