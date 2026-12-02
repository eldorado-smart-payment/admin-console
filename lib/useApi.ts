"use client";

import { useCallback, useEffect, useEffectEvent, useState, type SetStateAction } from "react";
import { errorMessage } from "@/lib/format";

type Settled<T> = { key: string | null; tick: number; data: T | null; error: string | null };

/**
 * Run `fetcher` whenever `key` changes (pass a string built from the request's
 * inputs, e.g. JSON.stringify(filters)). Pass `null` as the key to skip fetching.
 *
 * While a new request is in flight the previous data stays available (lists dim
 * rather than blank out). Responses from superseded requests are ignored.
 */
export function useApi<T>(fetcher: () => Promise<T>, key: string | null) {
  const [tick, setTick] = useState(0);
  const [settled, setSettled] = useState<Settled<T>>({ key: null, tick: -1, data: null, error: null });
  const runFetcher = useEffectEvent(() => fetcher());

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    runFetcher()
      .then((data) => {
        if (!cancelled) setSettled({ key, tick, data, error: null });
      })
      .catch((err) => {
        if (!cancelled) setSettled((s) => ({ key, tick, data: s.data, error: errorMessage(err, "Failed to load") }));
      });
    return () => {
      cancelled = true;
    };
  }, [key, tick]);

  const loading = key !== null && (settled.key !== key || settled.tick !== tick);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  /** Replace the data locally, e.g. with the object a mutation returned. */
  const setData = useCallback((next: SetStateAction<T | null>) => {
    setSettled((s) => ({
      ...s,
      data: typeof next === "function" ? (next as (prev: T | null) => T | null)(s.data) : next,
    }));
  }, []);

  return { data: settled.data, setData, error: loading ? null : settled.error, loading, reload };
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
