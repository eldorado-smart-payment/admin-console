import { act, renderHook, waitFor } from "@testing-library/react";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearApiCache, useApi } from "@/lib/useApi";

afterEach(() => {
  clearApiCache();
  vi.useRealTimers();
});

/** A fetcher whose responses we release by hand. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useApi cache", () => {
  it("shows the last result at once on remount, then replaces it with the fresh one", async () => {
    const first = renderHook(() => useApi(async () => ["a"], "items:p1"));
    await waitFor(() => expect(first.result.current.data).toEqual(["a"]));
    first.unmount();

    const fresh = deferred<string[]>();
    const second = renderHook(() => useApi(() => fresh.promise, "items:p1"));
    // Cached data on the very first render, flagged as still loading.
    expect(second.result.current.data).toEqual(["a"]);
    expect(second.result.current.loading).toBe(true);
    await act(async () => fresh.resolve(["b"]));
    expect(second.result.current.data).toEqual(["b"]);
    expect(second.result.current.loading).toBe(false);
  });

  it("shows a cached page when the key changes back to it", async () => {
    const pages: Record<string, ReturnType<typeof deferred<string>>> = { "1": deferred(), "2": deferred() };
    const { result, rerender } = renderHook(({ p }) => useApi(() => pages[p].promise, `list:${p}`), { initialProps: { p: "1" } });
    await act(async () => pages["1"].resolve("page 1"));
    rerender({ p: "2" });
    await act(async () => pages["2"].resolve("page 2"));
    expect(result.current.data).toBe("page 2");

    pages["1"] = deferred();
    rerender({ p: "1" });
    expect(result.current.data).toBe("page 1");
    expect(result.current.loading).toBe(true);
  });

  it("never caches errors, and keeps keys apart", async () => {
    const failing = renderHook(() => useApi(() => Promise.reject(new Error("boom")), "thing:1"));
    await waitFor(() => expect(failing.result.current.error).toBe("boom"));
    failing.unmount();
    const other = renderHook(() => useApi(() => new Promise<string>(() => {}), "other:1"));
    expect(other.result.current.data).toBeNull();
    const again = renderHook(() => useApi(() => new Promise<string>(() => {}), "thing:1"));
    expect(again.result.current.data).toBeNull();
  });

  it("setData updates the cache, so a later visit sees the edit", async () => {
    const first = renderHook(() => useApi(async () => ({ name: "old" }), "role:1"));
    await waitFor(() => expect(first.result.current.data).toEqual({ name: "old" }));
    act(() => first.result.current.setData({ name: "new" }));
    first.unmount();
    const second = renderHook(() => useApi(() => new Promise<{ name: string }>(() => {}), "role:1"));
    expect(second.result.current.data).toEqual({ name: "new" });
  });

  it("is emptied by clearApiCache (logout) and entries expire", async () => {
    const first = renderHook(() => useApi(async () => 1, "n:1"));
    await waitFor(() => expect(first.result.current.data).toBe(1));
    first.unmount();
    clearApiCache();
    expect(renderHook(() => useApi(() => new Promise<number>(() => {}), "n:1")).result.current.data).toBeNull();

    vi.useFakeTimers();
    const d = deferred<number>();
    const second = renderHook(() => useApi(() => d.promise, "n:2"));
    await act(async () => d.resolve(2));
    second.unmount();
    act(() => vi.advanceTimersByTime(5 * 60 * 1000 + 1));
    expect(renderHook(() => useApi(() => new Promise<number>(() => {}), "n:2")).result.current.data).toBeNull();
  });
});

// The cache is shared by every page, so a key must start with a name for what it fetches.
// A bare JSON.stringify(query) would let two pages with the same filters swap data.
describe("useApi keys", () => {
  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(name) ? [p] : [];
    });
  }

  /** The text of each useApi(...) call's last argument. */
  function keyArgs(src: string): string[] {
    const keys: string[] = [];
    for (let i = src.indexOf("useApi("); i !== -1; i = src.indexOf("useApi(", i + 1)) {
      let depth = 0;
      let lastComma = -1;
      let j = i + "useApi".length;
      for (; j < src.length; j++) {
        const c = src[j];
        if (c === "`") j = src.indexOf("`", j + 1);
        else if (c === "(" || c === "[" || c === "{") depth++;
        else if (c === ")" || c === "]" || c === "}") {
          depth--;
          if (depth === 0) break;
        } else if (c === "," && depth === 1) lastComma = j;
      }
      let arg = src.slice(lastComma + 1, j).trim();
      if (arg === "") {
        // Trailing comma: take the argument before it.
        const body = src.slice(i, lastComma);
        arg = body.slice(body.lastIndexOf("\n")).trim();
      }
      keys.push(arg.replace(/\s+/g, " "));
    }
    return keys;
  }

  it("every key starts with a literal name", () => {
    const files = [...sources("app"), ...sources("components")];
    const bad: string[] = [];
    let count = 0;
    for (const file of files) {
      for (const key of keyArgs(readFileSync(file, "utf8"))) {
        count++;
        // Strip a leading condition: `x ? <key> : null` or `x ? null : <key>`.
        const k = key.replace(/^[^`"?]*\?\s*/, "").replace(/^null\s*:\s*/, "");
        if (!/^[`"][a-z]/i.test(k)) bad.push(`${file}: ${key}`);
      }
    }
    expect(count).toBeGreaterThan(50);
    expect(bad).toEqual([]);
  });
});
