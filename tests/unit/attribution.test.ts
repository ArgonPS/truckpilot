import { describe, expect, it } from "vitest";
import { decodeTouch, encodeTouch, organicTouch, parseConsent, serializeConsent, touchFromUrl } from "@/lib/attribution";
import { renderTemplate } from "@/server/notifications/email";
import { assertSafeLinks } from "@/server/notifications/email";

describe("attribution", () => {
  it("captures UTM parameters and click IDs, and referrer host only", () => {
    const t = touchFromUrl(new URL("https://truckpilot.example/owner-operators?utm_source=google&utm_medium=cpc&utm_campaign=dot&gclid=abc123&email=x@y.com"), "https://www.google.com/search?q=my+name")!;
    expect(t).toMatchObject({ utmSource: "google", utmMedium: "cpc", utmCampaign: "dot", gclid: "abc123", landingPath: "/owner-operators", referrer: "www.google.com" });
    expect(JSON.stringify(t)).not.toContain("x@y.com");
    expect(JSON.stringify(t)).not.toContain("my+name");
    expect(decodeTouch(encodeTouch(t))).toEqual(t);
  });

  it("returns null without campaign parameters, and organic touches otherwise", () => {
    const url = new URL("https://truckpilot.example/pricing");
    expect(touchFromUrl(url, null)).toBeNull();
    expect(organicTouch(url, "https://truckpilot.example/").referrer).toBeUndefined();
    expect(decodeTouch("%7Bbroken")).toBeNull();
  });

  it("parses consent strictly; unknown values mean no consent", () => {
    expect(parseConsent(serializeConsent({ analytics: true, ads: false }))).toEqual({ analytics: true, ads: false, decided: true });
    expect(parseConsent("v1.a1.m1")).toEqual({ analytics: true, ads: true, decided: true });
    expect(parseConsent("yes")).toEqual({ analytics: false, ads: false, decided: false });
    expect(parseConsent(undefined).decided).toBe(false);
  });
});

describe("email templates", () => {
  it("renders placeholders and strips control characters", () => {
    expect(renderTemplate("Hi {{name}}, {{ missing }}!", { name: "Sam\u0007" })).toBe("Hi Sam, !");
  });
  it("only allows links to the app's own origin", () => {
    expect(() => assertSafeLinks({ resultsUrl: "http://localhost:3000/assessment/results/1" })).not.toThrow();
    expect(() => assertSafeLinks({ resultsUrl: "https://evil.example/phish" })).toThrow();
    expect(() => assertSafeLinks({ name: "https://evil.example" })).not.toThrow();
  });
});
