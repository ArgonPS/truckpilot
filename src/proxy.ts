import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic checks only (Next 16 "proxy", formerly middleware). Real authorization happens
 * server-side in every page/action via requireUser / requireOrgContext / requireStaff.
 */
const SESSION_COOKIES = ["better-auth.session_token", "__Secure-better-auth.session_token"];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const hasSession = SESSION_COOKIES.some((c) => req.cookies.has(c));
  if (!hasSession && (pathname.startsWith("/app") || pathname.startsWith("/admin") || pathname.startsWith("/onboarding"))) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/admin/:path*", "/onboarding/:path*"],
};
