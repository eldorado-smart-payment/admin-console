import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ACCESS_COOKIE } from "@/lib/session";

const protectedRoutes = ["/dashboard", "/transactions", "/kyc", "/admin", "/bill-payments", "/finance", "/banks", "/config", "/providers", "/notifications", "/hubs", "/tiers", "/migrations", "/ads", "/cards", "/business", "/support", "/users", "/webhooks"];

export function proxy(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  const { pathname } = request.nextUrl;

  // next.config.ts turns off Next's own slash redirect for the sake of /api.
  if (pathname !== "/" && pathname.endsWith("/")) {
    const url = new URL(request.url);
    // A single leading slash: "//other.site/" must not become a link to another site.
    url.pathname = `/${pathname.replace(/^\/+|\/+$/g, "")}`;
    return NextResponse.redirect(url, 308);
  }

  const isProtected = protectedRoutes.some((route) => pathname.startsWith(route));
  const isAuthPage = pathname === "/" || pathname === "/otp" || pathname === "/register" || pathname === "/forgot-password";

  if (isProtected && !token) {
    const loginUrl = new URL("/", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isAuthPage && token) {
    const hasPendingOtp = request.cookies.get("pending_email")?.value;
    if (hasPendingOtp && pathname === "/") {
      return NextResponse.redirect(new URL("/otp", request.url));
    }
    if (!hasPendingOtp && pathname === "/otp") {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.png$).*)"],
};
