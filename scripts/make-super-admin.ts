/**
 * Promote an existing, email-verified account to super administrator. Run once after launch, from a
 * shell on the server (Render: truckpilot-web > Shell):
 *   tsx scripts/make-super-admin.ts you@yourdomain.com
 * The person must first sign up on the site and verify their email. Admins must enroll in 2FA
 * before the staff console opens (ADMIN_MFA_OPTIONAL is never set in production).
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !email.includes("@")) {
  console.error("usage: tsx scripts/make-super-admin.ts <email>");
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

async function main() {
  const user = await db.user.findUnique({ where: { email } });
  if (!user) throw new Error(`No account for ${email}. Sign up on the site first.`);
  if (!user.emailVerified) throw new Error(`${email} has not verified their email yet.`);
  if (user.platformRole === "SUPER_ADMIN") {
    console.log(`${email} is already a super administrator.`);
  } else {
    await db.$transaction([
      db.user.update({ where: { id: user.id }, data: { platformRole: "SUPER_ADMIN" } }),
      db.auditLog.create({
        data: {
          actorId: null,
          actorRole: "system",
          action: "staff.role_granted",
          targetType: "user",
          targetId: user.id,
          metadata: { platformRole: "SUPER_ADMIN", previous: user.platformRole, via: "scripts/make-super-admin.ts" },
        },
      }),
    ]);
    console.log(`${email} is now a super administrator.`);
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
