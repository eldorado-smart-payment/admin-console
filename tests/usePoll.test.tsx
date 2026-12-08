import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePoll } from "@/lib/useApi";

let visibility: DocumentVisibilityState = "visible";
function setVisibility(v: DocumentVisibilityState) {
  visibility = v;
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("usePoll", () => {
  it("polls while active and stops when inactive", () => {
    const reload = vi.fn();
    const { rerender } = renderHook(({ on }) => usePoll(reload, on, 1000), { initialProps: { on: true } });
    act(() => vi.advanceTimersByTime(3000));
    expect(reload).toHaveBeenCalledTimes(3);
    rerender({ on: false });
    act(() => vi.advanceTimersByTime(5000));
    expect(reload).toHaveBeenCalledTimes(3);
  });

  it("pauses in a background tab and refreshes at once when shown again", () => {
    const reload = vi.fn();
    renderHook(() => usePoll(reload, true, 1000));
    act(() => setVisibility("hidden"));
    act(() => vi.advanceTimersByTime(10_000));
    expect(reload).not.toHaveBeenCalled();
    act(() => setVisibility("visible"));
    expect(reload).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(1000));
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
