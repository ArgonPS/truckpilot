import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import { brand } from "@/config/brand";
import { db } from "@/server/db/client";
import { getEmailProvider } from "@/server/providers/email";

const isProd = process.env.NODE_ENV === "production";

export const auth = betterAuth({
  appName: brand.name,
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: prismaAdapter(db, { provider: "postgresql" }),
  advanced: {
    database: { generateId: "uuid" },
    useSecureCookies: isProd,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh daily
    freshAge: 60 * 15, // sensitive actions require a session younger than 15 minutes
    additionalFields: {
      activeOrganizationId: { type: "string", required: false, input: false },
    },
  },
  user: {
    additionalFields: {
      phone: { type: "string", required: false, input: true },
      platformRole: { type: "string", required: false, input: false, defaultValue: "NONE" },
      status: { type: "string", required: false, input: false, defaultValue: "ACTIVE" },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 30,
    sendResetPassword: async ({ user, url }) => {
      await getEmailProvider().send({
        to: user.email,
        subject: `Reset your ${brand.name} password`,
        text: `Hi ${user.name},\n\nUse this link to reset your password. It expires in 30 minutes.\n\n${url}\n\nIf you did not request this, you can ignore this email.`,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
    sendVerificationEmail: async ({ user, url }) => {
      await getEmailProvider().send({
        to: user.email,
        subject: `Verify your email for ${brand.name}`,
        text: `Hi ${user.name},\n\nPlease confirm your email address to activate your account:\n\n${url}\n\nThis link expires in 24 hours.`,
      });
    },
  },
  rateLimit: {
    enabled: process.env.NODE_ENV !== "test" && process.env.AUTH_RATE_LIMIT !== "off",
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 300, max: 3 },
      "/two-factor/verify-totp": { window: 60, max: 5 },
    },
  },
  databaseHooks: {
    session: {
      create: {
        // Suspended or deactivated accounts cannot obtain sessions.
        before: async (session) => {
          const user = await db.user.findUnique({ where: { id: session.userId }, select: { status: true } });
          if (!user || user.status !== "ACTIVE") {
            throw new APIError("FORBIDDEN", { message: "This account is not active. Contact support." });
          }
        },
      },
    },
  },
  plugins: [twoFactor({ issuer: brand.name }), nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
