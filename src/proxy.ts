import { NextResponse, type NextRequest } from "next/server";
import {
  ATTRIBUTION_MAX_AGE, FIRST_TOUCH_COOKIE, LAST_TOUCH_COOKIE, VISITOR_COOKIE, encodeTouch, organicTouch, touchFromUrl,
} from "@/lib/attribution";

/**
 * Next 16 "proxy" (formerly middleware).
 * 1. Optimistic auth redirects only. Real authorization happens server-side in every page/action.
 * 2. First-party attribution cookies (visitor key, first touch, last touch). Campaign parameters only;
 *    no personal data. Click IDs are only persisted to the database later if ad consent was given.
 */
const SESSION_COOKIES = ["better-auth.session_token", "__Secure-better-auth.session_token"];
const PROTECTED = ["/app", "/admin", "/onboarding"];
const isProtected = (pathname: string) => PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const hasSession = SESSION_COOKIES.some((c) => req.cookies.has(c));
  if (!hasSession && isProtected(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  const res = NextResponse.next();
  if (req.method !== "GET" || isProtected(pathname)) return res;
  const secure = req.nextUrl.protocol === "https:";
  const opts = { httpOnly: true, sameSite: "lax" as const, secure, path: "/", maxAge: ATTRIBUTION_MAX_AGE };
  if (!req.cookies.has(VISITOR_COOKIE)) res.cookies.set(VISITOR_COOKIE, crypto.randomUUID(), opts);
  const referrer = req.headers.get("referer");
  const campaign = touchFromUrl(req.nextUrl, referrer);
  if (!req.cookies.has(FIRST_TOUCH_COOKIE)) res.cookies.set(FIRST_TOUCH_COOKIE, encodeTouch(campaign ?? organicTouch(req.nextUrl, referrer)), opts);
  if (campaign) res.cookies.set(LAST_TOUCH_COOKIE, encodeTouch(campaign), opts);
  return res;
}

export const config = {
  // Pages only: skip API routes, Next internals and static files.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.[a-zA-Z0-9]+$).*)"],
};
