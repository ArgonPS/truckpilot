import { NextResponse, type NextRequest } from "next/server";
import { resumeFromToken } from "@/server/modules/onboarding";
import { ONBOARDING_COOKIE } from "@/lib/attribution";

/** Restores an in-progress assessment from the (consented) reminder email link. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const sessionKey = await resumeFromToken(token);
  const res = NextResponse.redirect(new URL(sessionKey ? "/assessment" : "/assessment?expired=1", req.url));
  if (sessionKey) {
    res.cookies.set(ONBOARDING_COOKIE, sessionKey, { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/", maxAge: 60 * 60 * 24 * 30 });
  }
  res.headers.set("cache-control", "no-store");
  res.headers.set("referrer-policy", "no-referrer");
  return res;
}
