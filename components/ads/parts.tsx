"use client";

/** Shared pieces of the Ads Banners section. */
import { Tag } from "@/components/ui/kit";
import { ApiError } from "@/lib/api";
import type { BannerState } from "@/lib/adsApi";

export const STATE_LABEL: Record<BannerState, string> = {
  live: "Live",
  scheduled: "Scheduled",
  expired: "Ended",
  inactive: "Switched off",
};

const STATE_TONE: Record<BannerState, "green" | "blue" | "grey" | "amber"> = {
  live: "green",
  scheduled: "blue",
  expired: "grey",
  inactive: "amber",
};

export function BannerStateTag({ state }: { state: BannerState }) {
  return <Tag tone={STATE_TONE[state]}>{STATE_LABEL[state]}</Tag>;
}

/**
 * A banner picture. Plain <img>: images live on the media host or CDN, whose host
 * varies by environment, so next/image's remotePatterns can't list it.
 */
export function BannerImage({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} loading="lazy" className={`bg-surface-container object-cover ${className}`} />
  );
}

/** `errors` from a 400, flattened to one message per field: {"end_date": ["…"]} → {end_date: "…"}. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError)) return {};
  const errors = (err.body as { errors?: unknown } | null)?.errors;
  if (!errors || typeof errors !== "object" || Array.isArray(errors)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(errors as Record<string, unknown>)) {
    out[k] = Array.isArray(v) ? v.map(String).join(" ") : String(v);
  }
  return out;
}

/** An ApiError, or a `useApi` result, that the server refused with 401/403. */
export function forbidden(err: unknown) {
  const status = err instanceof ApiError ? err.status : err && typeof err === "object" && "status" in err ? (err as { status: unknown }).status : null;
  return status === 403 || status === 401;
}
