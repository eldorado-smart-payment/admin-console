"use client";

import { useCallback, useEffect, useEffectEvent, useState, type SetStateAction } from "react";
import { errorMessage } from "@/lib/format";

type Settled<T> = { key: string | null; tick: number; data: T | null; error: string | null; status: number | null };


const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX = 100;
type CacheEntry = { data: unknown; timer: ReturnType<typeof setTimeout> };
const cache = new Map<string, CacheEntry>();

function httpStatus(err: unknown): number | null {
  const status = err && typeof err === "object" ? (err as { status?: unknown }).status : undefined;
  return typeof status === "number" ? status : null;
}

function readCache<T>(key: string | null): { data: T } | undefined {
  const entry = key === null ? undefined : cache.get(key);
  return entry && { data: entry.data as T };
}

function writeCache(key: string, data: unknown) {
  const old = cache.get(key);
  if (old) {
    clearTimeout(old.timer);
    cache.delete(key); // re-insert so the Map's order stays least-recently-written first
  }
  const timer = setTimeout(() => {
    if (cache.get(key)?.timer === timer) cache.delete(key);
  }, CACHE_TTL_MS);
  cache.set(key, { data, timer });
  if (cache.size > CACHE_MAX) {
    const first = cache.entries().next().value;
    if (first) {
      clearTimeout(first[1].timer);
      cache.delete(first[0]);
    }
  }
}

function dropCache(key: string) {
  clearTimeout(cache.get(key)?.timer);
  cache.delete(key);
}

/** Forget every cached response, e.g. on logout so the next staff member sees nothing of ours. */
export function clearApiCache() {
  for (const entry of cache.values()) clearTimeout(entry.timer);
  cache.clear();
}


export function useApi<T>(fetcher: () => Promise<T>, key: string | null) {
  const [tick, setTick] = useState(0);
  const [settled, setSettled] = useState<Settled<T>>(() => ({ key: null, tick: -1, data: readCache<T>(key)?.data ?? null, error: null, status: null }));
  const runFetcher = useEffectEvent(() => fetcher());

  // When the key changes, show what we last saw for it (if anything) until the request returns.
  const [shownKey, setShownKey] = useState(key);
  if (key !== shownKey) {
    setShownKey(key);
    const cached = readCache<T>(key);
    if (cached) setSettled((s) => ({ ...s, data: cached.data }));
  }

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    runFetcher()
      .then((data) => {
        if (cancelled) return;
        writeCache(key, data);
        setSettled({ key, tick, data, error: null, status: null });
      })
      .catch((err) => {
        if (!cancelled) setSettled((s) => ({ key, tick, data: s.data, error: errorMessage(err, "Failed to load"), status: httpStatus(err) }));
      });
    return () => {
      cancelled = true;
    };
  }, [key, tick]);

  const loading = key !== null && (settled.key !== key || settled.tick !== tick);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  /** Replace the data locally, e.g. with the object a mutation returned. */
  const setData = useCallback(
    (next: SetStateAction<T | null>) => {
      setSettled((s) => {
        const data = typeof next === "function" ? (next as (prev: T | null) => T | null)(s.data) : next;
        if (key !== null) {
          if (data === null) dropCache(key);
          else writeCache(key, data);
        }
        return { ...s, data };
      });
    },
    [key],
  );

  /** `status`: the HTTP status of the failed request (e.g. 403), so pages can tell "no permission" apart. */
  return { data: settled.data, setData, error: loading ? null : settled.error, status: loading ? null : settled.status, loading, reload };
}

export function useDebounced<T>(value: T, delay = 400): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/** Filter state for list pages: changing any filter resets to page 1. */
export function useFilters<F extends Record<string, string>>(initial: F) {
  const [initialFilters] = useState(initial);
  const [filters, setFilters] = useState<F>(initial);
  const [page, setPage] = useState(1);
  const set = useCallback(<K extends keyof F>(key: K, value: F[K]) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  }, []);
  const reset = useCallback(() => {
    setFilters(initialFilters);
    setPage(1);
  }, [initialFilters]);
  return { filters, set, reset, page, setPage };
}

/**
 * Call `reload` every `ms` while `active`, e.g. to follow a running job.
 * Pauses while the tab is in the background (no requests nobody will see) and
 * refreshes straight away when the tab is shown again.
 */
export function usePoll(reload: () => void, active: boolean, ms = 15000) {
  const tick = useEffectEvent(() => reload());
  useEffect(() => {
    if (!active) return;
    const timer: { id?: ReturnType<typeof setInterval> } = {};
    const start = () => {
      clearInterval(timer.id);
      timer.id = setInterval(() => tick(), ms);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        tick();
        start();
      } else {
        clearInterval(timer.id);
      }
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer.id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active, ms]);
}
