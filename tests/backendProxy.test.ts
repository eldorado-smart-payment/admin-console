// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backendPath, forwardToBackend, secondsLeft } from "@/lib/server/backendProxy";
import { proxy } from "@/proxy";

const BACKEND = "https://backend.example";
const fetchMock = vi.fn();

type Init = { method?: string; headers?: Record<string, string>; body?: BodyInit };
const request = (path: string, { method = "GET", headers = {}, body }: Init = {}) =>
  new NextRequest(`https://console.example${path}`, {
    method,
    body,
    headers: { "sec-fetch-site": "same-origin", cookie: "staff_access=acc; staff_refresh=ref; signed_in=1", ...headers },
  });
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const sent = () => {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { headers: Headers }];
  return { url, ...init };
};

beforeEach(() => {
  vi.stubEnv("API_BASE", `${BACKEND}/`);
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("forwarding", () => {
  it("keeps the path, final slash and query, and adds the staff token", async () => {
    fetchMock.mockResolvedValue(json(200, { data: [] }));
    const res = await forwardToBackend(request("/api/staff/banks/?page=2&q=a%20b"));
    expect(sent().url).toBe(`${BACKEND}/staff/banks/?page=2&q=a%20b`);
    expect(sent().headers.get("authorization")).toBe("Bearer acc");
    expect(await res.json()).toEqual({ data: [] });
  });

  it("doesn't add a slash where the backend has none", async () => {
    fetchMock.mockResolvedValue(json(200, {}));
    await forwardToBackend(request("/api/staff/webhooks/12"));
    expect(sent().url).toBe(`${BACKEND}/staff/webhooks/12`);
  });

  it("never forwards cookies or a token the page supplies", async () => {
    fetchMock.mockResolvedValue(json(200, {}));
    await forwardToBackend(request("/api/staff/banks/", { headers: { cookie: "signed_in=1", authorization: "Bearer forged" } }));
    expect(sent().headers.get("cookie")).toBeNull();
    expect(sent().headers.get("authorization")).toBeNull();
  });

  it.each(["/api/ads/banners/", "/api/misc/email/unsubscribe/?token=t"])("sends no staff token to the public %s", async (path) => {
    fetchMock.mockResolvedValue(json(200, {}));
    await forwardToBackend(request(path));
    expect(sent().headers.get("authorization")).toBeNull();
  });

  it("sends the console key and the client's address", async () => {
    vi.stubEnv("API_PROXY_KEY", "k");
    fetchMock.mockResolvedValue(json(200, {}));
    await forwardToBackend(request("/api/staff/banks/", { headers: { "x-forwarded-for": "203.0.113.9" } }));
    expect(sent().headers.get("x-console-key")).toBe("k");
    expect(sent().headers.get("x-forwarded-for")).toBe("203.0.113.9");
  });

  it("passes uploads through byte for byte", async () => {
    fetchMock.mockResolvedValue(json(201, {}));
    const bytes = new Uint8Array([0, 255, 13, 10]);
    await forwardToBackend(request("/api/staff/ads/banners/", { method: "POST", body: bytes, headers: { "content-type": "multipart/form-data; boundary=x" } }));
    expect(sent().headers.get("content-type")).toBe("multipart/form-data; boundary=x");
    expect(new Uint8Array(sent().body as ArrayBuffer)).toEqual(bytes);
  });
});

describe("what the browser gets back", () => {
  it("keeps the file name and drops headers that describe the backend", async () => {
    fetchMock.mockResolvedValue(
      new Response("a,b", {
        headers: {
          "Content-Type": "text/csv", "Content-Disposition": 'attachment; filename="x.csv"', "X-Request-Id": "r1",
          Server: "gunicorn", "Set-Cookie": "sessionid=1", "Access-Control-Allow-Origin": "*",
        },
      }),
    );
    const res = await forwardToBackend(request("/api/staff/transactions/?export=csv"));
    expect(res.headers.get("content-disposition")).toContain("x.csv");
    expect(res.headers.get("x-request-id")).toBe("r1");
    for (const h of ["server", "set-cookie", "access-control-allow-origin"]) expect(res.headers.get(h)).toBeNull();
    expect(await res.text()).toBe("a,b");
  });

  it("hides the backend's address in redirects, errors and outages", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 301, headers: { Location: `${BACKEND}/staff/banks/?a=1` } }));
    expect((await forwardToBackend(request("/api/staff/banks"))).headers.get("location")).toBe("/api/staff/banks/?a=1");

    fetchMock.mockResolvedValueOnce(new Response(`<h1>${BACKEND}</h1>`, { status: 500, headers: { "Content-Type": "text/html" } }));
    const broken = await forwardToBackend(request("/api/staff/banks/"));
    expect([broken.status, await broken.text()]).toEqual([500, '{"message":"Request failed (500)"}']);

    fetchMock.mockRejectedValueOnce(new Error(`connect ECONNREFUSED ${BACKEND}`));
    const down = await forwardToBackend(request("/api/staff/banks/"));
    expect(down.status).toBe(502);
    expect(await down.text()).not.toContain("backend.example");
  });

  it("sandboxes files a browser would run as a page", async () => {
    fetchMock.mockResolvedValue(new Response("<svg/>", { headers: { "Content-Type": "image/svg+xml" } }));
    const res = await forwardToBackend(request("/api/media/a.svg"));
    expect(res.headers.get("content-security-policy")).toContain("sandbox");
  });

  it("handles an empty 204", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    expect((await forwardToBackend(request("/api/staff/ads/banners/1/", { method: "DELETE" }))).status).toBe(204);
  });
});

describe("refused requests", () => {
  it.each([
    "/api/api/wallet/", "/api/auth/users/me/", "/api/admin/", "/api/staff/..%2fapi/wallet/", "/api/staff/%2e%2e%2fadmin/",
    "/api/staff/users/token/refresh", "/api/staff/users/%74oken/refresh", "/api/staff//users/token/refresh", "/api/staff%5c..%5cadmin/",
  ])("doesn't forward %s", async (path) => {
    expect((await forwardToBackend(request(path))).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses requests started by another site", async () => {
    const post = (headers: Record<string, string>) => forwardToBackend(request("/api/staff/banks/", { method: "POST", body: "{}", headers }));
    expect((await post({ "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post({ "sec-fetch-site": "same-site" })).status).toBe(403);
    expect((await post({ "sec-fetch-site": "none" })).status).toBe(403);
    // No Sec-Fetch-Site (plain http): the Origin has to match.
    expect((await post({ "sec-fetch-site": "" })).status).toBe(403);
    expect((await post({ "sec-fetch-site": "", host: "console.example", origin: "https://evil.example" })).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValue(json(200, {}));
    expect((await post({ "sec-fetch-site": "", host: "console.example", origin: "https://console.example" })).status).toBe(200);
  });

  it("refuses to forward to the console itself", async () => {
    vi.stubEnv("API_BASE", "https://console.example");
    const res = await forwardToBackend(request("/api/staff/users/login/", { method: "POST", body: "{}", headers: { host: "console.example" } }));
    expect(res.status).toBe(500);
    expect((await res.json()).message).toMatch(/API_BASE points at the console/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses uploads over 50 MB", async () => {
    const res = await forwardToBackend(request("/api/staff/ads/banners/", { method: "POST", body: "x", headers: { "content-length": "60000000" } }));
    expect(res.status).toBe(413);
  });
});

describe("session cookies", () => {
  const verify = (path = "/api/staff/users/verify-login-otp/") => forwardToBackend(request(path, { method: "POST", body: '{"otp_code":"123456"}' }));

  it.each(["verify-login-otp", "verify%2Dlogin-otp"])("%s: keeps the tokens out of the response and in HttpOnly cookies", async (name) => {
    fetchMock.mockResolvedValue(json(200, { message: "ok", data: { access_token: "A1", refresh_token: "R1", email: "a@b.c" } }));
    const res = await verify(`/api/staff/users/${name}/`);
    expect(await res.json()).toEqual({ message: "ok", data: { email: "a@b.c" } });
    expect(sent().headers.get("authorization")).toBeNull();
    const cookies = res.headers.getSetCookie();
    expect(cookies.find((c) => c.startsWith("staff_access=A1"))).toMatch(/HttpOnly/i);
    expect(cookies.find((c) => c.startsWith("staff_refresh=R1"))).toMatch(/HttpOnly/i);
    expect(cookies.find((c) => c.startsWith("signed_in=1"))).not.toMatch(/HttpOnly/i);
  });

  it("passes a wrong code through without starting a session", async () => {
    fetchMock.mockResolvedValue(json(400, { message: "Invalid OTP" }));
    const res = await verify();
    expect([res.status, await res.json()]).toEqual([400, { message: "Invalid OTP" }]);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("ends the cookie with the token", () => {
    const jwt = (exp: number) => `h.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.s`;
    expect(secondsLeft(jwt(Date.now() / 1000 + 900))).toBeGreaterThan(890);
    expect(secondsLeft(jwt(Date.now() / 1000 + 900))).toBeLessThanOrEqual(900);
    expect(secondsLeft("opaque")).toBe(604800);
  });

  it.each([
    ["the backend accepts", () => fetchMock.mockResolvedValue(json(200, {}))],
    ["the backend is down", () => fetchMock.mockRejectedValue(new Error("down"))],
  ])("sign-out clears the cookies when %s", async (_, setup) => {
    setup();
    const res = await forwardToBackend(request("/api/auth/users/logout/", { method: "POST" }));
    expect(res.status).toBe(200);
    expect(sent().url).toBe(`${BACKEND}/auth/users/logout/`);
    expect(JSON.parse(sent().body as string)).toEqual({ refresh_token: "ref" });
    const cookies = res.headers.getSetCookie();
    expect(cookies).toHaveLength(3);
    for (const c of cookies) expect(c).toMatch(/Max-Age=0/i);
  });
});

describe("route guard", () => {
  const visit = (path: string, cookie = "") => proxy(new NextRequest(`https://console.example${path}`, { headers: { cookie } }));

  it("needs the session cookie on protected pages", () => {
    expect(visit("/banks").headers.get("location")).toContain("/?redirect=%2Fbanks");
    expect(visit("/banks", "auth_token=old").headers.get("location")).toContain("/?redirect=");
    expect(visit("/banks", "staff_access=a").headers.get("location")).toBeNull();
  });

    it("removes a final slash without ever leaving the site", () => {
    expect(visit("/staff/set-password/?uid=1&token=t").headers.get("location")).toBe("https://console.example/staff/set-password?uid=1&token=t");
    expect(visit("//evil.example/").headers.get("location")).toMatch(/^https:\/\/console\.example\//);
  });

  it("keeps backend paths allowed only under their exact names", () => {
    expect(backendPath("/api/staffing/")).toBeNull();
    expect(backendPath("/api/media/a.pdf")).toBe("media/a.pdf");
  });
});
