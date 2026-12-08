import "server-only";
import { cookies } from "next/headers";
import { ONBOARDING_COOKIE } from "@/lib/attribution";
import { getOnboarding } from "@/server/modules/onboarding";

/** Reads (never creates) the visitor's onboarding session key. For server components. */
export async function readOnboardingSessionKey(): Promise<string | null> {
  const v = (await cookies()).get(ONBOARDING_COOKIE)?.value;
  return v && /^[A-Za-z0-9_-]{20,64}$/.test(v) ? v : null;
}

export async function getCurrentOnboarding() {
  const key = await readOnboardingSessionKey();
  return key ? getOnboarding(key) : null;
}
