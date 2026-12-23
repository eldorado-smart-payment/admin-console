import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SECTION_PROBES, checkAccess, clearAccess, sectionOf } from "@/lib/access";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/transactions/disputes",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/AuthContext", () => ({
  useAuth: () => ({ user: { email: "ada@eldoradosp.com", first_name: "Ada" }, logout: vi.fn() }),
}));

import { Sidebar } from "@/components/layout/Sidebar";

/** The visible label of each sidebar link (the icon's ligature name is text too, so skip it). */
const labels = () => screen.getAllByRole("link").map((l) => l.querySelector("span:last-child")?.textContent ?? "");

const res = (status: number) => new Response(status === 200 ? '{"message":"ok","data":{}}' : '{"message":"no"}', { status });

/** Answer each probe path by the first matching rule; anything unmatched is allowed. */
function backend(rules: [string, number][]) {
  return vi.fn((url: string) => {
    const rule = rules.find(([prefix]) => url.startsWith(`/api/staff${prefix}`));
    return Promise.resolve(res(rule ? rule[1] : 200));
  });
}

describe("section access", () => {
  afterEach(() => {
    cleanup();
    clearAccess();
    vi.unstubAllGlobals();
  });

  it("hides a section only when every probe for it is refused", async () => {
    vi.stubGlobal("fetch", backend([
      ["/cards/", 403],
      ["/payment-links/", 403], // invoices still allowed → Business stays
      ["/config/", 401],
      ["/providers/", 500], // a backend error doesn't hide anything
    ]));
    const a = await checkAccess();
    expect(a["/cards"]).toBe(false);
    expect(a["/config"]).toBe(false);
    expect(a["/business"]).toBe(true);
    expect(a["/providers"]).toBe(true);
    expect(a["/dashboard"]).toBe(true);
  });

  it("asks each endpoint once, even when sections share it", async () => {
    const fetchMock = backend([]);
    vi.stubGlobal("fetch", fetchMock);
    await checkAccess();
    const urls = fetchMock.mock.calls.map((c) => c[0]);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.filter((u) => u.includes("/finance-audit/reports/summary/"))).toHaveLength(1);
  });

  it("hides nothing when everything is refused (the session ended, not the permissions)", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(res(401))));
    const a = await checkAccess();
    expect(Object.values(a).every(Boolean)).toBe(true);
  });

  it("matches a page to its most specific section", () => {
    expect(sectionOf("/transactions/disputes/12")).toBe("/transactions/disputes");
    expect(sectionOf("/transactions/TX1")).toBe("/transactions");
    expect(sectionOf("/cards/list/abc")).toBe("/cards/list");
    expect(sectionOf("/cards")).toBe("/cards");
    expect(sectionOf("/cards/waitlist")).toBe("/cards/waitlist");
    expect(sectionOf("/settings")).toBeNull();
    expect(Object.keys(SECTION_PROBES)).toContain("/support");
  });
});

describe("sidebar", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    cleanup();
    clearAccess();
    vi.unstubAllGlobals();
  });

  it("lists only the sections the staff member can use", async () => {
    vi.stubGlobal("fetch", backend([["/cards/", 403], ["/admin/", 403], ["/roles/", 403], ["/config/", 403]]));
    await act(async () => render(<Sidebar mobileOpen={false} collapsed={false} onClose={() => {}} />));
    const links = labels();
    expect(links).toContain("Dashboard");
    expect(links).toContain("Transactions");
    expect(links).not.toContain("Virtual Cards");
    expect(links).not.toContain("Admin Console");
    expect(links).not.toContain("Configuration");
    // Only the more specific match is highlighted.
    const link = (label: string) => screen.getAllByRole("link").find((l) => l.querySelector("span:last-child")?.textContent === label)!;
    expect(link("Disputes").className).toContain("bg-secondary");
    expect(link("Transactions").className).not.toContain("bg-secondary");
  });

  it("shows only the dashboard while it is still checking", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    await act(async () => render(<Sidebar mobileOpen={false} collapsed={false} onClose={() => {}} />));
    expect(labels().filter((l) => l !== "Settings")).toEqual(["Dashboard"]);
    expect(screen.getByRole("status", { name: "Loading your sections" })).toBeTruthy();
  });

  it("reuses the saved answer for the same person instead of asking again", async () => {
    sessionStorage.setItem("section_access", JSON.stringify({
      owner: "ada@eldoradosp.com", at: Date.now(), access: { ...Object.fromEntries(Object.keys(SECTION_PROBES).map((k) => [k, true])), "/banks": false },
    }));
    const fetchMock = vi.fn(() => Promise.resolve(res(200)));
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => render(<Sidebar mobileOpen={false} collapsed={false} onClose={() => {}} />));
    expect(labels()).not.toContain("Banks");
    expect(labels()).toContain("Configuration");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
