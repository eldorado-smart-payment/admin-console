"use client";

/** Create or edit a banner (multipart: the image goes up with the other fields). */
import { useState } from "react";
import { PHONE, PhonePreview, type PhoneSlide } from "@/components/ads/PhonePreview";
import { fieldErrors, forbidden } from "@/components/ads/parts";
import { Icon } from "@/components/ui/Icon";
import { Alert, Field, Modal, btnPrimary, btnSecondary, inputCls } from "@/components/ui/kit";
import { errorMessage } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import {
  BANNER_IMAGE_MAX_MB, BANNER_IMAGE_TYPES, SUGGESTED_SCREENS, bannerImageProblem, createBanner, isoToLocalInput, listPublicBanners, localInputToIso, updateBanner,
  type Banner, type BannerCategory, type BannerInput,
} from "@/lib/adsApi";

type Props = {
  banner?: Banner | null;
  categories: BannerCategory[];
  /** Screens already used by other banners, offered as suggestions. */
  screens?: string[];
  /** Shown above the form, e.g. why an ended banner needs a new end date. */
  hint?: string;
  onClose: () => void;
  onSaved: (b: Banner, message: string) => void;
};

export function BannerForm({ banner, categories, screens = [], hint, onClose, onSaved }: Props) {
  const editing = !!banner;
  const [initial] = useState(() => ({
    category: banner?.category.id ?? categories[0]?.id ?? "",
    title: banner?.title ?? "",
    entry_screen: banner?.entry_screen ?? "",
    link_url: banner?.link_url ?? "",
    start: isoToLocalInput(banner?.start_date),
    end: isoToLocalInput(banner?.end_date),
    is_active: banner?.is_active ?? true,
  }));
  const [form, setForm] = useState(initial);
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    const field = k === "start" ? "start_date" : k === "end" ? "end_date" : k;
    setErrors((e) => ({ ...e, [field]: "" }));
  };

  const pickImage = (file: File | null) => {
    setErrors((e) => ({ ...e, image: "" }));
    if (preview) URL.revokeObjectURL(preview);
    if (!file) {
      setImage(null);
      setPreview(null);
      return;
    }
    const problem = bannerImageProblem(file);
    if (problem) {
      setImage(null);
      setPreview(null);
      setErrors((e) => ({ ...e, image: problem }));
      return;
    }
    setImage(file);
    setPreview(URL.createObjectURL(file));
  };

  // The same checks the server makes, so most mistakes show before uploading.
  const startMs = form.start ? new Date(form.start).getTime() : NaN;
  const endMs = form.end ? new Date(form.end).getTime() : NaN;
  const local: Record<string, string> = {};
  if (!form.category) local.category = "Choose a category.";
  if (!form.title.trim()) local.title = "Give the banner a title.";
  else if (form.title.trim().length > 255) local.title = "At most 255 characters.";
  if (form.entry_screen.trim().length > 25) local.entry_screen = "At most 25 characters.";
  if (form.link_url.trim() && !/^https?:\/\/\S+$/i.test(form.link_url.trim())) local.link_url = "Enter a full link starting with https://";
  if (!form.start) local.start_date = "Choose when it starts.";
  if (!form.end) local.end_date = "Choose when it ends.";
  else if (!Number.isNaN(startMs) && endMs <= startMs) local.end_date = "End date must be after the start date.";
  else if (form.is_active && endMs <= now) local.end_date = "End date must be in the future for an active banner.";
  if (!editing && !image) local.image = "Upload the banner image.";
  const shown = { ...local, ...Object.fromEntries(Object.entries(errors).filter(([, v]) => v)) };
  const invalid = Object.keys(local).length > 0;
  const dirty = !editing || !!image || (Object.keys(initial) as (keyof typeof initial)[]).some((k) => form[k] !== initial[k]);

  const save = async () => {
    if (invalid) return;
    setBusy(true);
    setError(null);
    setErrors({});
    const input: BannerInput = {
      category: form.category,
      title: form.title.trim(),
      entry_screen: form.entry_screen.trim(),
      link_url: form.link_url.trim(),
      start_date: localInputToIso(form.start),
      end_date: localInputToIso(form.end),
      is_active: form.is_active,
      image,
    };
    // When editing send only what changed: the date inputs have no seconds, so re-sending an
    // untouched end of 23:59:59 would move it to 23:59:00.
    const changed: Partial<BannerInput> = {};
    if (banner) {
      if (form.category !== initial.category) changed.category = input.category;
      if (form.title !== initial.title) changed.title = input.title;
      if (form.entry_screen !== initial.entry_screen) changed.entry_screen = input.entry_screen;
      if (form.link_url !== initial.link_url) changed.link_url = input.link_url;
      if (form.start !== initial.start) changed.start_date = input.start_date;
      if (form.end !== initial.end) changed.end_date = input.end_date;
      if (form.is_active !== initial.is_active) changed.is_active = input.is_active;
      if (image) changed.image = image;
    }
    const request = banner ? () => updateBanner(banner.id, changed) : () => createBanner(input);
    let res: Awaited<ReturnType<typeof createBanner>> | null = null;
    let failure: unknown = null;
    try {
      res = await request();
    } catch (err) {
      failure = err;
    }
    if (res) {
      onSaved(res.data, res.message || (editing ? "Banner updated" : "Banner created"));
    } else {
      const fields = fieldErrors(failure);
      setErrors(fields);
      setError(
        forbidden(failure)
          ? `You don't have permission to ${editing ? "edit" : "create"} banners.`
          : Object.keys(fields).length
            ? "Check the highlighted fields."
            : errorMessage(failure, "Couldn't save the banner"),
      );
    }
    setBusy(false);
  };

  const err = (k: string) => (shown[k] ? <p className="text-[11px] text-error mt-0.5">{shown[k]}</p> : null);
  const suggestions = [...new Set([...SUGGESTED_SCREENS, ...screens.filter(Boolean).map((s) => s.toLowerCase())])];
  const currentImage = preview ?? banner?.image_url ?? null;

  return (
    <Modal
      wide
      title={editing ? `Edit “${banner.title}”` : "New banner"}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose} disabled={busy}>Cancel</button>
          <button className={btnPrimary} onClick={save} disabled={busy || invalid || !dirty}>
            {busy ? (image ? "Uploading…" : "Saving…") : editing ? "Save changes" : "Create banner"}
          </button>
        </>
      }
    >
      <div className="space-y-4 text-body-sm">
        {hint && <Alert tone="info">{hint}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}

        <div className="grid gap-5 md:grid-cols-[1fr_auto]">
          <div className="space-y-3">
            <Field label="Title">
              <input className={inputCls} value={form.title} maxLength={255} onChange={(e) => set("title", e.target.value)} placeholder="Get 5% cashback on transfers" />
              {err("title")}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Category">
                <select className={inputCls} value={form.category} onChange={(e) => set("category", e.target.value)}>
                  {!form.category && <option value="">Choose…</option>}
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                {err("category")}
              </Field>
              <Field label="Screen in the app" hint="Optional, e.g. home">
                <input className={inputCls} list="banner-screens" value={form.entry_screen} maxLength={25} onChange={(e) => set("entry_screen", e.target.value)} placeholder="home" />
                <datalist id="banner-screens">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
                {err("entry_screen")}
              </Field>
            </div>
            <Field label="Link when tapped" hint="Optional">
              <input className={inputCls} type="url" value={form.link_url} onChange={(e) => set("link_url", e.target.value)} placeholder="https://eldoradosp.com/promo" />
              {err("link_url")}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Starts">
                <input className={inputCls} type="datetime-local" value={form.start} onChange={(e) => set("start", e.target.value)} />
                {err("start_date")}
              </Field>
              <Field label="Ends">
                <input className={inputCls} type="datetime-local" value={form.end} min={form.start || undefined} onChange={(e) => set("end", e.target.value)} />
                {err("end_date")}
              </Field>
            </div>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" className="mt-1" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} />
              <span>
                <b>Active</b>
                <span className="block text-[12px] text-on-surface-variant">Shows in the app between the start and end dates. Turn off to hide it without deleting it.</span>
              </span>
            </label>
            {err("is_active")}
          </div>

          <div
            className="space-y-2 md:w-[17rem]"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pickImage(e.dataTransfer.files[0] ?? null);
            }}
          >
            <p className="text-[10px] font-bold text-outline uppercase">In the app</p>
            <label className={`${btnPrimary} w-full cursor-pointer`}>
              <Icon name="upload" className="text-[16px]" /> {image ? "Choose another image" : editing ? "Replace image" : "Upload image"}
              <input type="file" accept={BANNER_IMAGE_TYPES.join(",")} className="sr-only" onChange={(e) => pickImage(e.target.files?.[0] ?? null)} />
            </label>
            {image && (
              <p className="text-[11px] text-on-surface-variant truncate" title={image.name}>
                {image.name} · {(image.size / 1024 / 1024).toFixed(2)} MB
                <button type="button" className="ml-2 text-secondary font-bold hover:underline" onClick={() => pickImage(null)}>Remove</button>
              </p>
            )}
            {err("image")}
            <InAppPreview
              id={banner?.id ?? "new"}
              title={form.title.trim() || "Your banner"}
              image={currentImage}
              linkUrl={form.link_url.trim()}
              start={form.start ? localInputToIso(form.start) : ""}
              screen={form.entry_screen.trim()}
            />
            <p className="text-[11px] text-outline">
              You can also drop a picture on the phone. Shown at {PHONE.banner.width}×{PHONE.banner.height} and cropped to fill, so {PHONE.banner.width * 3}×{PHONE.banner.height * 3} looks sharpest. PNG,
              JPEG, GIF or WebP, up to {BANNER_IMAGE_MAX_MB} MB.{editing ? " Leave it to keep the current picture." : ""}
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function startMs(iso: string) {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * This banner on the app's home screen, in its place among the banners showing now
 * (newest start first, as the app gets them). Nothing is saved.
 */
function InAppPreview({ id, title, image, linkUrl, start, screen }: {
  id: string;
  title: string;
  image: string | null;
  linkUrl: string;
  start: string;
  screen: string;
}) {
  const filters = { entry_screen: screen, category: "" };
  const live = useApi(() => listPublicBanners(filters), `ad-public:${JSON.stringify(filters)}`);
  const others = (Array.isArray(live.data) ? live.data : []).filter((b) => b.id !== id);
  const mine: PhoneSlide & { start_date: string } = { id, title, image_url: image ?? "", link_url: linkUrl || null, start_date: start };
  const slides: PhoneSlide[] = [...others, mine]
    .map((b, i) => ({ b, i }))
    // Newest start first; ties keep the server's order.
    .sort((x, y) => {
      const byStart = startMs(y.b.start_date) - startMs(x.b.start_date);
      return byStart !== 0 ? byStart : x.i - y.i;
    })
    .map(({ b }) => b);
  const at = slides.indexOf(mine);
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "preview";

  return (
    <div className="space-y-2">
      {/* A new picture, place or set of banners starts again on this banner. */}
      <PhonePreview key={`${slides.length}:${at}:${image}`} slides={slides} startAt={at} width={272} autoPlay={false} fileName={`banner-${slug}`} />
      {live.error && <p className="text-[11px] text-error">Couldn&apos;t load the other banners showing now, so only this one is on the phone.</p>}
      {live.loading && !live.data && <p className="text-[11px] text-outline">Loading the other banners showing now…</p>}
      {others.length > 0 && (
        <p className="text-[11px] text-outline">
          With the {others.length} other banner{others.length === 1 ? "" : "s"} showing now{screen ? <> on <b>{screen}</b></> : ""}. Press ▶ to watch them slide, tap the banner to see where it opens.
        </p>
      )}
    </div>
  );
}
