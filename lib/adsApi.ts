/**
 * Ads banners (archive/docs/ads_banner_api_contract.md).
 * Staff: categories and banners under /staff/ads/. Public: GET /ads/banners/ (what the app shows now).
 */
import { apiClient, apiUpload } from "@/lib/api";
import { toQuery } from "@/lib/format";
import type { Envelope, Paginated } from "@/lib/staffApi";

type Query = Record<string, string | number | boolean | undefined | null>;

// ─── Objects ────────────────────────────────────────────────────────────────

export type BannerCategory = {
  id: string;
  name: string;
  description: string | null;
  banner_count: number;
  created_at: string;
  updated_at: string;
};

export type Banner = {
  id: string;
  category: { id: string; name: string };
  title: string;
  entry_screen: string | null;
  image_url: string;
  link_url: string | null;
  is_active: boolean;
  /** is_active and start_date ≤ now < end_date. */
  is_live: boolean;
  start_date: string;
  end_date: string;
  created_at: string;
  updated_at: string;
};

/** What the public endpoint returns: live banners only. */
export type PublicBanner = Pick<Banner, "id" | "category" | "title" | "entry_screen" | "image_url" | "link_url" | "start_date" | "end_date">;

export const BANNER_STATES = ["live", "scheduled", "expired", "inactive"] as const;
export type BannerState = (typeof BANNER_STATES)[number];

/** Screens the app is known to show banners on; entry_screen is free text (≤ 25 chars). */
export const SUGGESTED_SCREENS = ["home", "transfer", "bills"];

/** Accepted image types and the default size limit (BROADCAST_IMAGE_MAX_MB). */
export const BANNER_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
export const BANNER_IMAGE_MAX_MB = 5;

// ─── Staff: categories ──────────────────────────────────────────────────────

const ADS = "/ads";
const CATEGORIES = `${ADS}/categories/`;
const BANNERS = `${ADS}/banners/`;

const get = async <T>(path: string, q?: Query) => ((await apiClient(`${path}${toQuery(q ?? {})}`, { method: "GET" })) as Envelope<T>).data;
const send = async <T>(method: string, path: string, body?: unknown) => (await apiClient(path, { method, body })) as Envelope<T>;

export const listBannerCategories = (q: { search?: string; page?: number }) => get<Paginated<BannerCategory>>(CATEGORIES, q);

/** Every category, for pickers (follows the pages; categories are few). */
export async function listAllBannerCategories(): Promise<BannerCategory[]> {
  const all: BannerCategory[] = [];
  for (let page = 1; page <= 20; page++) {
    const res = await listBannerCategories({ page });
    all.push(...res.data);
    if (!res.nextPage) break;
  }
  return all;
}

export const getBannerCategory = (id: string) => get<BannerCategory>(`${CATEGORIES}${id}/`);
export const createBannerCategory = (body: { name: string; description?: string | null }) => send<BannerCategory>("POST", CATEGORIES, body);
export const updateBannerCategory = (id: string, body: { name?: string; description?: string | null }) =>
  send<BannerCategory>("PATCH", `${CATEGORIES}${id}/`, body);
/** 409 with errors.banner_count while the category still has banners. */
export const deleteBannerCategory = (id: string) => send<null>("DELETE", `${CATEGORIES}${id}/`);

// ─── Staff: banners ─────────────────────────────────────────────────────────

export type BannerFilters = { category?: string; entry_screen?: string; search?: string; state?: string; page?: number };

export const listBanners = (q: BannerFilters) => get<Paginated<Banner>>(BANNERS, q);
export const getBanner = (id: string) => get<Banner>(`${BANNERS}${id}/`);

/** Fields of the create/edit form. `image` only when adding or replacing the picture. */
export type BannerInput = {
  category: string;
  title: string;
  start_date: string;
  end_date: string;
  entry_screen: string;
  link_url: string;
  is_active: boolean;
  image?: File | null;
};

function bannerForm(input: Partial<BannerInput>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined || v === null) continue;
    if (k === "image") form.append("image", v as File);
    else form.append(k, typeof v === "boolean" ? String(v) : String(v));
  }
  return form;
}

/** POST multipart; the image is required. */
export async function createBanner(input: BannerInput) {
  return (await apiUpload<Envelope<Banner>>(BANNERS, bannerForm(input))).body;
}

/** PATCH multipart: only the fields given change; without `image` the current picture is kept. */
export async function updateBanner(id: string, input: Partial<BannerInput>) {
  return (await apiUpload<Envelope<Banner>>(`${BANNERS}${id}/`, bannerForm(input), "PATCH")).body;
}

export const deleteBanner = (id: string) => send<null>("DELETE", `${BANNERS}${id}/`);

// ─── Public: what the app shows now ─────────────────────────────────────────

/** GET /ads/banners/ (no auth): active banners inside their dates, newest start first. Not paginated. */
export async function listPublicBanners(q: { category?: string; entry_screen?: string }) {
  const res = (await apiClient(`/ads/banners/${toQuery(q)}`, { method: "GET", root: true, auth: false })) as Envelope<PublicBanner[]>;
  return res.data;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Where a banner stands at `now`, matching the list's `state` filter. */
export function bannerState(b: Pick<Banner, "is_active" | "start_date" | "end_date">, now: number): BannerState {
  const start = Date.parse(b.start_date);
  const end = Date.parse(b.end_date);
  if (end <= now) return "expired";
  if (!b.is_active) return "inactive";
  if (start > now) return "scheduled";
  return "live";
}

/** A datetime-local value ("2026-12-10T09:00") as ISO 8601 with this browser's offset ("…+01:00"). */
export function localInputToIso(value: string): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(Math.abs(Math.trunc(n))).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(off / 60)}:${pad(off % 60)}`;
}

/** An ISO date from the API ("…Z") as a datetime-local value in this browser's time. */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Problems with an image before uploading it, or null when it is fine. */
export function bannerImageProblem(file: Pick<File, "type" | "size">, maxMb = BANNER_IMAGE_MAX_MB): string | null {
  if (!BANNER_IMAGE_TYPES.includes(file.type)) return "Upload a PNG, JPEG, GIF or WebP image.";
  if (file.size > maxMb * 1024 * 1024) return `Images can be at most ${maxMb} MB.`;
  return null;
}
