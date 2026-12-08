"use server";
import { z } from "zod";
import { headers } from "next/headers";
import { db } from "@/server/db/client";
import { checkRateLimit } from "@/lib/rate-limit";

const schema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(100),
  email: z.string().trim().email("Enter a valid email").max(200),
  company: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(32).optional(),
  topic: z.string().trim().max(60).default("general"),
  message: z.string().trim().min(10, "Tell us a little more (10+ characters)").max(4000),
  website: z.string().max(0).optional(), // honeypot
});

export type ContactState = { ok: boolean; errors?: Record<string, string>; message?: string };

export async function submitContact(_prev: ContactState, formData: FormData): Promise<ContactState> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0] ?? "local";
  if (!checkRateLimit(`contact:${ip}`, 5, 10 * 60_000).allowed) return { ok: false, message: "Too many messages. Please try again later." };
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
    return { ok: false, errors };
  }
  const { website: _hp, ...data } = parsed.data;
  void _hp;
  await db.contactSubmission.create({ data });
  return { ok: true, message: "Thanks! We'll get back to you within one business day." };
}
