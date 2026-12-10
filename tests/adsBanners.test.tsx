import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BannerForm } from "@/components/ads/BannerForm";
import { PhonePreview } from "@/components/ads/PhonePreview";
import {
  bannerImageProblem, bannerState, createBanner, deleteBannerCategory, isoToLocalInput, listBannerCategories, listBanners, listPublicBanners,
  localInputToIso, updateBanner, type Banner, type BannerCategory,
} from "@/lib/adsApi";
import { ApiError } from "@/lib/api";
import { clearApiCache } from "@/lib/useApi";

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem("access_token", "staff-token");
  clearApiCache();
  // The public list (the phone in the form asks for it) is a list; anything else an object.
  fetchMock.mockImplementation(async (u: unknown) =>
    jsonResponse(200, { message: "ok", data: /\/ads\/banners\/(\?|$)/.test(String(u)) && !String(u).includes("/staff/") ? [] : {} }),
  );
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const url = (i = 0) => String(fetchMock.mock.calls[i][0]);
const init = (i = 0) => fetchMock.mock.calls[i][1] as RequestInit;
const form = (i = 0) => init(i).body as FormData;
/** Index of the first call that changes something (the form also reads the public list). */
const saveCall = () => fetchMock.mock.calls.findIndex((c) => ["POST", "PATCH"].includes(String((c[1] as RequestInit | undefined)?.method)));

const category: BannerCategory = { id: "cat-1", name: "Promotions", description: null, banner_count: 1, created_at: "", updated_at: "" };
const banner = (over: Partial<Banner> = {}): Banner => ({
  id: "ban-1", category: { id: "cat-1", name: "Promotions" }, title: "Cashback", entry_screen: "home",
  image_url: "https://cdn.example.com/ads/banners/a.png", link_url: null, is_active: true, is_live: true,
  start_date: "2026-12-10T00:00:00Z", end_date: "2099-12-31T22:59:59Z", created_at: "", updated_at: "", ...over,
});

describe("ads endpoints", () => {
  it("lists categories and banners under /staff/ads/ with their filters", async () => {
    await listBannerCategories({ search: "Pro", page: 2 });
    await listBanners({ state: "scheduled", category: "cat-1", entry_screen: "home", search: "cash", page: 1 });
    expect(url(0)).toMatch(/\/staff\/ads\/categories\/\?search=Pro&page=2$/);
    expect(url(1)).toMatch(/\/staff\/ads\/banners\/\?state=scheduled&category=cat-1&entry_screen=home&search=cash&page=1$/);
  });

  it("creates with multipart (image included) and patches only what is given", async () => {
    const image = new File(["x"], "b.png", { type: "image/png" });
    await createBanner({ category: "cat-1", title: "T", start_date: "2026-12-10T00:00:00+01:00", end_date: "2026-12-31T23:59:59+01:00", entry_screen: "home", link_url: "", is_active: true, image });
    await updateBanner("ban-1", { is_active: false });
    expect(url(0)).toMatch(/\/staff\/ads\/banners\/$/);
    expect(init(0).method).toBe("POST");
    expect(form(0).get("image")).toBeInstanceOf(File);
    expect(form(0).get("is_active")).toBe("true");
    expect(form(0).get("start_date")).toBe("2026-12-10T00:00:00+01:00");
    // No JSON content type: the browser must set the multipart boundary.
    expect(new Headers(init(0).headers).get("Content-Type")).toBeNull();
    expect(url(1)).toMatch(/\/staff\/ads\/banners\/ban-1\/$/);
    expect(init(1).method).toBe("PATCH");
    expect([...form(1).keys()]).toEqual(["is_active"]);
  });

  it("reads the public list without the staff prefix or a token", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { message: "Banners retrieved", data: [] }));
    expect(await listPublicBanners({ entry_screen: "home" })).toEqual([]);
    expect(url(0)).not.toMatch(/\/staff\//);
    expect(url(0)).toMatch(/\/ads\/banners\/\?entry_screen=home$/);
    expect(new Headers(init(0).headers).get("Authorization")).toBeNull();
  });

  it("a category with banners can't be deleted (409)", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(409, { message: "Delete or move this category's banners first", errors: { banner_count: 3 } }));
    const err = await deleteBannerCategory("cat-1").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(409);
  });
});

describe("helpers", () => {
  const now = Date.parse("2026-12-15T12:00:00Z");
  it("bannerState matches the list's state filter", () => {
    expect(bannerState(banner({ start_date: "2026-12-10T00:00:00Z", end_date: "2026-12-31T00:00:00Z" }), now)).toBe("live");
    expect(bannerState(banner({ start_date: "2026-12-20T00:00:00Z", end_date: "2026-12-31T00:00:00Z" }), now)).toBe("scheduled");
    expect(bannerState(banner({ end_date: "2026-12-14T00:00:00Z" }), now)).toBe("expired");
    expect(bannerState(banner({ end_date: "2026-12-14T00:00:00Z", is_active: false }), now)).toBe("expired");
    expect(bannerState(banner({ is_active: false, end_date: "2026-12-31T00:00:00Z" }), now)).toBe("inactive");
  });

  it("datetime-local values go out with an offset and come back the same", () => {
    const iso = localInputToIso("2026-12-10T09:30");
    expect(iso).toMatch(/^2026-12-10T09:30:00[+-]\d{2}:\d{2}$/);
    expect(isoToLocalInput(iso)).toBe("2026-12-10T09:30");
    expect(localInputToIso("")).toBe("");
  });

  it("checks image type and size before upload", () => {
    expect(bannerImageProblem({ type: "image/webp", size: 1024 })).toBeNull();
    expect(bannerImageProblem({ type: "image/svg+xml", size: 10 })).toMatch(/PNG, JPEG, GIF or WebP/);
    expect(bannerImageProblem({ type: "image/png", size: 6 * 1024 * 1024 })).toMatch(/at most 5 MB/);
  });
});

describe("BannerForm", () => {
  it("needs an image and a future end date to create", async () => {
    render(<BannerForm categories={[category]} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getByText("Upload the banner image.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Create banner" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("editing sends only the changed fields and shows server field errors", async () => {
    const replies = [
      jsonResponse(400, { message: "Invalid banner", errors: { title: ["Too promotional."] } }),
      jsonResponse(200, { message: "Banner updated", data: banner({ title: "Cashback week" }) }),
    ];
    fetchMock.mockImplementation(async (_u: unknown, i?: RequestInit) => (i?.method === "PATCH" ? replies.shift() : jsonResponse(200, { message: "ok", data: [] })));
    const onSaved = vi.fn();
    render(<BannerForm banner={banner()} categories={[category]} onClose={() => {}} onSaved={onSaved} />);
    const save = screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true); // nothing changed yet
    fireEvent.change(screen.getByDisplayValue("Cashback"), { target: { value: "Cashback week" } });
    fireEvent.click(save);
    await waitFor(() => expect(screen.getByText("Too promotional.")).toBeTruthy());
    expect([...form(saveCall()).entries()]).toEqual([["title", "Cashback week"]]);
    expect(init(saveCall()).method).toBe("PATCH");

    fireEvent.click(save);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ title: "Cashback week" }), "Banner updated"));
  });

  it("rejects a file that isn't an accepted image before uploading", () => {
    const { container } = render(<BannerForm categories={[category]} onClose={() => {}} onSaved={() => {}} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["<svg/>"], "a.svg", { type: "image/svg+xml" })] } });
    expect(screen.getByText("Upload a PNG, JPEG, GIF or WebP image.")).toBeTruthy();
    expect(saveCall()).toBe(-1);
  });
});

describe("PhonePreview", () => {
  const slides = [
    { id: "a", title: "First", image_url: "https://cdn.example.com/a.png" },
    { id: "b", title: "Second", image_url: "https://cdn.example.com/b.png" },
    { id: "c", title: "Third", image_url: "https://cdn.example.com/c.png" },
  ];

  it("slides on a timer, by dots and by dragging, and pauses on hover", () => {
    vi.useFakeTimers();
    try {
      render(<PhonePreview slides={slides} seconds={4} />);
      const caption = () => screen.getByText(/of 3/).parentElement?.textContent;
      expect(caption()).toContain("1 of 3 · First");
      act(() => vi.advanceTimersByTime(4000));
      expect(caption()).toContain("2 of 3 · Second");

      fireEvent.click(screen.getByLabelText("Show banner 3"));
      expect(caption()).toContain("3 of 3 · Third");
      act(() => vi.advanceTimersByTime(4000));
      expect(caption()).toContain("1 of 3 · First"); // wraps round

      const track = screen.getByAltText("First").parentElement?.parentElement as HTMLElement;
      fireEvent.pointerDown(track, { clientX: 200 });
      fireEvent.pointerUp(track, { clientX: 100 });
      expect(caption()).toContain("2 of 3 · Second");

      fireEvent.mouseEnter(track);
      act(() => vi.advanceTimersByTime(12000));
      expect(caption()).toContain("2 of 3 · Second");
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a placeholder and no dots when nothing is showing", () => {
    render(<PhonePreview slides={[]} emptyText="Nothing showing" />);
    expect(screen.getAllByText("Nothing showing").length).toBeGreaterThan(0);
    expect(screen.queryByLabelText(/Show banner/)).toBeNull();
  });

  it("tapping a banner shows where it opens; ▶ starts and stops the sliding", () => {
    vi.useFakeTimers();
    try {
      render(<PhonePreview slides={[{ ...slides[0], link_url: "https://eldoradosp.com/promo" }, slides[1]]} autoPlay={false} />);
      const track = screen.getByAltText("First").parentElement?.parentElement as HTMLElement;
      fireEvent.pointerDown(track, { clientX: 100 });
      fireEvent.pointerUp(track, { clientX: 101 });
      expect(screen.getByRole("status").textContent).toBe("Opens eldoradosp.com/promo");
      act(() => vi.advanceTimersByTime(3000));
      expect(screen.queryByRole("status")).toBeNull();

      act(() => vi.advanceTimersByTime(8000));
      expect(screen.getByText(/of 2/).parentElement?.textContent).toContain("1 of 2");
      fireEvent.click(screen.getByLabelText("Start sliding"));
      act(() => vi.advanceTimersByTime(4000));
      expect(screen.getByText(/of 2/).parentElement?.textContent).toContain("2 of 2");
    } finally {
      vi.useRealTimers();
    }
  });

  it("BannerForm puts the banner on the phone among the live ones, newest start first, and shows a picked image", async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse(200, { message: "ok", data: [
        { ...banner({ id: "old", title: "Old one", start_date: "2026-01-01T00:00:00Z" }) },
        { ...banner({ id: "newer", title: "Newer one", start_date: "2099-01-01T00:00:00Z" }) },
      ] }),
    );
    URL.createObjectURL = vi.fn(() => "blob:picked");
    URL.revokeObjectURL = vi.fn();
    const { container } = render(
      <BannerForm banner={banner({ id: "ban-1", title: "Cashback", start_date: "2026-06-01T00:00:00Z" })} categories={[category]} onClose={() => {}} onSaved={() => {}} />,
    );
    await screen.findByAltText("Old one");
    expect(url()).toContain("/ads/banners/?entry_screen=home");
    const order = () => screen.getAllByRole("img").map((i) => i.getAttribute("alt")).filter((a) => a && !a.startsWith("The app"));
    expect(order()).toEqual(["Newer one", "Cashback", "Old one"]);
    // Opens on this banner, standing still.
    expect(screen.getByText(/of 3/).parentElement?.textContent).toContain("2 of 3 · Cashback");

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "promo.png", { type: "image/png" })] } });
    expect(screen.getByAltText("Cashback").getAttribute("src")).toBe("blob:picked");
    expect(screen.getByText(/of 3/).parentElement?.textContent).toContain("2 of 3 · Cashback");
  });

  it("a new banner without an image has its place kept on the phone", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, { message: "ok", data: [] }));
    render(<BannerForm categories={[category]} onClose={() => {}} onSaved={() => {}} />);
    expect(await screen.findByText("Upload an image to see it here")).toBeTruthy();
  });
});
