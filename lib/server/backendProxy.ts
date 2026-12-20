import { NextRequest, NextResponse } from "next/server";
import { ACCESS_COOKIE, REFRESH_COOKIE, SIGNED_IN_COOKIE } from "@/lib/session";

/**
 * Forwards `/api/...` to the backend, so browsers only ever see the console's own address.
 *
 * This file must only be imported by server code: it knows the backend's address and handles the
 * staff tokens. The browser gets neither.
 */

/** The only backend paths the console may reach. Anything else is a 404 here. */
const ALLOWED = [/^staff\//, /^misc\//, /^ads\/banners\/$/, /^media\//, /^auth\/users\/logout\/$/];

/** Never forwarded: it answers with raw tokens, which must not reach the browser. */
const BLOCKED = [/^staff\/users\/token(\/|$)/];

/** Endpoints that need no login. The staff token is not sent to them. */
const PUBLIC = [
  /^staff\/users\/(login|verify-login-otp|resend-login-otp)\/$/,
  /^staff\/admin\/set-password\/$/,
  /^misc\/email\/unsubscribe\/$/,
  /^ads\/banners\/$/,
];

const VERIFY_OTP = "staff/users/verify-login-otp/";
const LOGOUT = "auth/users/logout/";

const REQUEST_HEADERS = ["accept", "accept-language", "content-type", "if-none-match", "user-agent", "x-forwarded-for"];
const RESPONSE_HEADERS = ["content-type", "content-disposition", "etag", "retry-after", "x-request-id"];

/** Types a browser would run as a page. They are sandboxed so an uploaded file can't act as the console. */
const ACTIVE_CONTENT = /^\s*(text\/html|application\/xhtml\+xml|image\/svg\+xml|(text|application)\/(xml|javascript))/i;

const MAX_BODY_BYTES = 50 * 1024 * 1024;
const DEFAULT_SESSION_SECONDS = 7 * 24 * 60 * 60;

function backendBase(): string {
  // NEXT_PUBLIC_API_BASE is the old name. It still works here, and no browser code reads it any more.
  return (process.env.API_BASE || process.env.NEXT_PUBLIC_API_BASE || "").replace(/\/+$/, "");
}

const fail = (status: number, message: string) =>
  NextResponse.json({ message }, { status, headers: { "Cache-Control": "no-store" } });

/** The path after `/api/`, exactly as sent (Django cares about the final slash), or null if it isn't allowed. */
export function backendPath(pathname: string): string | null {
  const path = pathname.replace(/^\/api\//, "");
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return null;
  }
  // `..%2f` survives URL parsing, and a server in front of the backend may decode it.
  if (/[\\\0]|\/\//.test(decoded) || decoded.split("/").includes("..")) return null;
  if (!ALLOWED.some((re) => re.test(decoded)) || BLOCKED.some((re) => re.test(decoded))) return null;
  return path;
}

/** Cookies are sent automatically, so another site must not be able to make the browser call us. */
export function isSameOrigin(req: NextRequest): boolean {
  const site = req.headers.get("sec-fetch-site");
  const safe = req.method === "GET" || req.method === "HEAD";
  if (site) return site === "same-origin" || (safe && site === "none");
  if (safe) return true;
  // Browsers leave Sec-Fetch-Site out on plain http, so fall back to comparing the Origin.
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return !!origin && new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Seconds until a JWT expires, so the cookie ends with the token. */
export function secondsLeft(token: string): number {
  try {
    const { exp } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    const left = Math.floor(exp - Date.now() / 1000);
    return left > 0 ? left : DEFAULT_SESSION_SECONDS;
  } catch {
    return DEFAULT_SESSION_SECONDS;
  }
}

const cookieOptions = () =>
  ({ path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" }) as const;

function clearSessionCookies(res: NextResponse) {
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, SIGNED_IN_COOKIE]) {
    res.cookies.set(name, "", { ...cookieOptions(), httpOnly: name !== SIGNED_IN_COOKIE, maxAge: 0 });
  }
}

/** Moves the tokens out of the sign-in response and into HttpOnly cookies. */
async function signIn(upstream: Response): Promise<NextResponse> {
  const body = await upstream.json().catch(() => null);
  const { access_token, refresh_token, ...profile } = body?.data ?? {};
  if (typeof access_token !== "string" || typeof refresh_token !== "string") {
    return fail(502, "Sign-in didn't complete. Please try again.");
  }
  const res = NextResponse.json({ message: body.message, data: profile }, { headers: { "Cache-Control": "no-store" } });
  const session = { ...cookieOptions(), maxAge: secondsLeft(access_token) };
  res.cookies.set(ACCESS_COOKIE, access_token, { ...session, httpOnly: true });
  res.cookies.set(REFRESH_COOKIE, refresh_token, { ...session, httpOnly: true });
  res.cookies.set(SIGNED_IN_COOKIE, "1", session);
  return res;
}

/** Always ends the session in this browser, even if the backend can't be told about it. */
async function signOut(req: NextRequest, base: string, headers: Headers): Promise<NextResponse> {
  const refresh_token = req.cookies.get(REFRESH_COOKIE)?.value;
  if (refresh_token) {
    headers.set("content-type", "application/json");
    const upstream = await fetch(`${base}/${LOGOUT}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ refresh_token }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!upstream?.ok) console.error("[api] backend sign-out failed", upstream?.status ?? "unreachable");
  }
  const res = NextResponse.json({ message: "Signed out" }, { headers: { "Cache-Control": "no-store" } });
  clearSessionCookies(res);
  return res;
}

/** Keeps a redirect to the backend on the console's address. Redirects elsewhere pass through. */
function publicLocation(location: string, target: string, base: string): string {
  const url = new URL(location, target);
  return url.host === new URL(base).host ? `/api${url.pathname}${url.search}` : url.href;
}

export async function forwardToBackend(req: NextRequest): Promise<NextResponse> {
  // Not req.nextUrl: that one may normalise the final slash.
  const { pathname, search } = new URL(req.url);
  const path = backendPath(pathname);
  if (!path) return fail(404, "Not found");
  // Compare the decoded form, so `%6Cogin` is treated like `login`.
  const endpoint = decodeURIComponent(path);
  if (!isSameOrigin(req)) return fail(403, "This request didn't come from the console.");

  const base = backendBase();
  if (!base) {
    console.error("[api] API_BASE is not set");
    return fail(500, "The console isn't set up correctly. Please contact support.");
  }

  if (new URL(base).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))) {
    // Forwarding to ourselves would loop through the console's own pages instead of reaching the backend.
    console.error("[api] API_BASE points at the console itself. Set it to the backend's address, e.g. http://127.0.0.1:8000");
    return fail(500, "The console isn't set up correctly: API_BASE points at the console, not the backend.");
  }

  const headers = new Headers();
  for (const name of REQUEST_HEADERS) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  // Lets the backend check that a request came through the console.
  if (process.env.API_PROXY_KEY) headers.set("x-console-key", process.env.API_PROXY_KEY);

  if (endpoint === LOGOUT) return req.method === "POST" ? signOut(req, base, headers) : fail(405, "Method not allowed");

  const token = req.cookies.get(ACCESS_COOKIE)?.value;
  if (token && !PUBLIC.some((re) => re.test(endpoint))) headers.set("authorization", `Bearer ${token}`);

  let body: ArrayBuffer | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    const tooBig = "That upload is too large (50 MB at most).";
    if (Number(req.headers.get("content-length")) > MAX_BODY_BYTES) return fail(413, tooBig);
    // Read in full rather than streamed: Django ignores the body of a request with no Content-Length.
    body = await req.arrayBuffer();
    if (body.byteLength > MAX_BODY_BYTES) return fail(413, tooBig);
  }

  const target = `${base}/${path}${search}`;
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers,
      body: body?.byteLength ? body : undefined,
      cache: "no-store",
      redirect: "manual",
    });
  } catch (err) {
    console.error("[api] backend unreachable", req.method, path, err);
    return fail(502, "We couldn't reach the server. Please try again in a moment.");
  }

  if (endpoint === VERIFY_OTP && upstream.ok) return signIn(upstream);

  const type = upstream.headers.get("content-type") ?? "";
  if (upstream.status >= 400 && ACTIVE_CONTENT.test(type)) {
    // An HTML error page can name the backend's host and settings.
    await upstream.body?.cancel();
    return fail(upstream.status, `Request failed (${upstream.status})`);
  }

  const out = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  for (const name of RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  if (ACTIVE_CONTENT.test(type)) out.set("Content-Security-Policy", "sandbox; default-src 'none'");
  const location = upstream.headers.get("location");
  if (location) out.set("location", publicLocation(location, target, base));

  return new NextResponse(upstream.body, { status: upstream.status, headers: out });
}
