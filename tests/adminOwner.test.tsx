import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/kit";
import { clearApiCache } from "@/lib/useApi";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(),
}));

import AdminUsersPage from "@/app/(main)/admin/page";

const admin = (id: number, first_name: string, extra: Record<string, unknown> = {}) => ({
  id, email: `${first_name.toLowerCase()}@eldoradosp.com`, username: first_name.toLowerCase(), first_name, last_name: "X",
  phone_number: null, is_active: true, is_superuser: false, invitation_pending: false, last_login: null,
  date_joined: "2026-01-01T00:00:00Z", profile: null, roles: [], permissions: [], ...extra,
});
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
const names = () => screen.getAllByRole("row").slice(1).map((r) => r.querySelector("p")?.textContent);

describe("admin users list", () => {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(
      url.includes("/roles/")
        ? json({ message: "ok", data: { data: [], count: 0, currentPage: 1, totalPages: 1 } })
        : json({ message: "ok", data: { data: [admin(1, "Ada"), admin(2, "Bola", { is_owner: true }), admin(3, "Chidi")], count: 3, currentPage: 1, totalPages: 1 } }),
    ),
  );
  beforeEach(() => vi.stubGlobal("fetch", fetchMock));
  afterEach(() => {
    cleanup();
    clearApiCache();
    vi.unstubAllGlobals();
  });

  it("puts the owner first, in gold, with an Owner badge", async () => {
    await act(async () => render(<AdminUsersPage />));
    expect(names()[0]).toContain("Bola");
    expect(names()[0]).toContain("Owner");
    const [owner, other] = screen.getAllByRole("row").slice(1);
    expect(owner.className).toContain("bg-secondary-fixed");
    expect(other.className).not.toContain("bg-secondary-fixed");
    expect(screen.getAllByText("Owner")).toHaveLength(1);
  });
});

describe("pinned table rows", () => {
  afterEach(cleanup);

  it("stay first in both sort directions", () => {
    const rows = [{ n: "b" }, { n: "z" }, { n: "a" }];
    render(
      <DataTable
        columns={[{ key: "n", header: "Name", sortValue: (r: { n: string }) => r.n, render: (r) => <p>{r.n}</p> }]}
        rows={rows}
        rowKey={(r) => r.n}
        pinned={(r) => r.n === "z"}
      />,
    );
    const order = () => screen.getAllByRole("row").slice(1).map((r) => r.textContent);
    expect(order()).toEqual(["z", "b", "a"]);
    fireEvent.click(screen.getByTitle("Sort by this column"));
    expect(order()).toEqual(["z", "a", "b"]);
    fireEvent.click(screen.getByTitle("Sort by this column"));
    expect(order()).toEqual(["z", "b", "a"]);
  });
});
