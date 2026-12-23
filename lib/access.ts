"use client";

import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/api";

/**
 * Which console sections the signed-in staff member can use.
 *
 * The sign-in response doesn't list permissions, so we ask the backend: each section has one or
 * two cheap reads that its page makes anyway. A section is shown when any of them succeeds, and
 * hidden when they all answer 401/403. Anything else (a 500, a timeout) keeps the section, so a
 * backend hiccup never hides a page someone is allowed to use. The backend still checks every
 * request; this only decides what the sidebar offers.
 */

/** Section href → reads under /staff that prove access. `null`: every staff member has it. */
export const SECTION_PROBES: Record<string, string[] | null> = {
  "/dashboard": null,
  "/transactions": ["/transactions/histories/?page=1&page_size=1"],
  "/transactions/disputes": ["/transactions/disputes/?page=1&page_size=1"],
  "/bill-payments": ["/finance-audit/bills/summary/"],
  "/finance": ["/finance-audit/reports/summary/"],
  "/hubs": ["/cashback/summary/", "/bulk-transfers/summary/", "/finance-audit/reports/summary/"],
  "/growth": [
    "/growth/campaigns/?page_size=1", "/growth/rewards/?page_size=1", "/growth/referrals/?page_size=1", "/growth/badges/", "/growth/issues/?page_size=1",
  ],
  // The Growth Hub's areas have separate permissions, so each tab is checked too.
  "/growth/campaigns": ["/growth/campaigns/?page_size=1"],
  "/growth/rewards": ["/growth/rewards/?page_size=1"],
  "/growth/referrals": ["/growth/referrals/?page_size=1"],
  "/growth/badges": ["/growth/badges/"],
  "/growth/issues": ["/growth/issues/?page_size=1"],
  "/growth/customers": ["/growth/rewards/?page_size=1"],
  "/growth/settings": ["/config/"],
  "/cards": [
    "/cards/overview/", "/cards/payments/?page_size=1", "/cards/cardholders/?page_size=1", "/cards/products/?page_size=1", "/cards/waitlist/summary/",
  ],
  // Each Cards tab has its own permission (virtual_card_staff_api_contract.md, Access).
  "/cards/list": ["/cards/overview/"],
  "/cards/payments": ["/cards/payments/?page_size=1"],
  "/cards/cardholders": ["/cards/cardholders/?page_size=1"],
  "/cards/products": ["/cards/products/?page_size=1"],
  "/cards/settings": ["/cards/settings/"],
  "/cards/waitlist": ["/cards/waitlist/summary/"],
  "/business": ["/payment-links/?page_size=1", "/invoices/?page_size=1"],
  "/banks": ["/banks/"],
  "/config": ["/config/"],
  "/providers": ["/providers/"],
  "/admin": ["/admin/?page_size=1", "/roles/?page_size=1"],
  "/users": ["/users/all-users/?page_size=1"],
  "/migrations": ["/account-migrations/summary/"],
  "/notifications": null,
  "/ads": ["/ads/banners/?page_size=1"],
  "/kyc": ["/user-kyc-management/?page_size=1"],
  "/tiers": ["/tiers/locked-accounts/?page_size=1"],
  "/webhooks": ["/webhooks/?page_size=1"],
  "/support": ["/contact-messages/?page_size=1", "/faqs/?page_size=1", "/announcements/?page_size=1", "/email-templates/?page_size=1"],
};

export type Access = Record<string, boolean>;
type Outcome = "yes" | "no" | "unknown";

const STORE_KEY = "section_access";
const FRESH_MS = 10 * 60 * 1000;

let inflight: { owner: string; promise: Promise<Access> } | null = null;

async function probe(path: string): Promise<Outcome> {
  try {
    const res = await fetch(`${API_BASE}${path}`, { method: "GET" });
    if (res.ok) return "yes";
    if (res.status === 401 || res.status === 403) return "no";
    return "unknown";
  } catch {
    return "unknown";
  }
}

/** Run every probe once (shared paths are asked once) and work out each section. */
export async function checkAccess(): Promise<Access> {
  const paths = [...new Set(Object.values(SECTION_PROBES).flatMap((p) => p ?? []))];
  const results = new Map(await Promise.all(paths.map(async (p) => [p, await probe(p)] as const)));

  // Every probe refused: the session itself is gone, not the permissions. Don't hide anything;
  // the next real request sends them back to sign in.
  if ([...results.values()].every((r) => r === "no")) {
    return Object.fromEntries(Object.keys(SECTION_PROBES).map((href) => [href, true]));
  }

  return Object.fromEntries(
    Object.entries(SECTION_PROBES).map(([href, probes]) => [
      href,
      probes === null || probes.some((p) => results.get(p) !== "no"),
    ]),
  );
}

type Stored = { owner: string; at: number; access: Access };

function readStored(owner: string): Stored | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? "null") as Stored | null;
    return s && s.owner === owner ? s : null;
  } catch {
    return null;
  }
}

/** Forget what we worked out, e.g. on sign-out so the next person starts fresh. */
export function clearAccess() {
  inflight = null;
  try {
    sessionStorage.removeItem(STORE_KEY);
  } catch {
    // storage unavailable: nothing was saved
  }
}

function load(owner: string): Promise<Access> {
  if (inflight?.owner === owner) return inflight.promise;
  const promise = checkAccess().then((access) => {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({ owner, at: Date.now(), access } satisfies Stored));
    } catch {
      // storage full or blocked: we just ask again next time
    }
    return access;
  });
  inflight = { owner, promise };
  promise.finally(() => {
    if (inflight?.promise === promise) inflight = null;
  });
  return promise;
}

/** The section (by its sidebar href) that a path belongs to: the longest href that prefixes it. */
export function sectionOf(pathname: string): string | null {
  let best: string | null = null;
  for (const href of Object.keys(SECTION_PROBES)) {
    if ((pathname === href || pathname.startsWith(href + "/")) && (!best || href.length > best.length)) best = href;
  }
  return best;
}

/**
 * Access for `owner` (the signed-in email). `access` is null until the first check finishes;
 * after that the last answer is shown at once and quietly re-checked every 10 minutes.
 */
export function useSectionAccess(owner: string | null | undefined) {
  const [state, setState] = useState<{ owner: string; access: Access } | null>(null);

  useEffect(() => {
    if (!owner) return;
    let cancelled = false;
    const stored = readStored(owner);
    if (stored) queueMicrotask(() => !cancelled && setState({ owner, access: stored.access }));
    if (!stored || Date.now() - stored.at > FRESH_MS) {
      load(owner).then((access) => !cancelled && setState({ owner, access }));
    }
    return () => {
      cancelled = true;
    };
  }, [owner]);

  const access = state && state.owner === owner ? state.access : null;
  return {
    ready: access !== null,
    /** Unknown hrefs (and everything while loading) count as allowed. */
    can: (href: string) => access?.[href] ?? true,
    access,
  };
}
