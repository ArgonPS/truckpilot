import type { Metadata } from "next";
import { Section } from "@/components/marketing/sections";
import { verifyCertificate } from "@/server/modules/academy";
import { brand } from "@/config/brand";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Verify a completion record", robots: { index: false } };

export default async function VerifyCertificatePage({ params }: PageProps<"/certificates/[code]">) {
  const { code } = await params;
  const cert = await verifyCertificate(code);
  return (
    <Section className="py-16">
      <div className="mx-auto max-w-lg rounded-xl border bg-card p-8 text-center" data-testid="certificate-verify">
        {cert ? (
          <>
            <h1 className="text-xl font-semibold text-primary">Valid completion record</h1>
            <p className="mt-4 text-sm">{cert.user.name} ({cert.organization.name}) completed <strong>{cert.course.title}</strong> on {formatDate(cert.issuedAt)}.</p>
          </>
        ) : (
          <h1 className="text-xl font-semibold text-primary">No record found for this code</h1>
        )}
        <p className="mt-6 text-xs text-muted-foreground">Completion records are issued by {brand.name}, a private company, and are not government certifications.</p>
      </div>
    </Section>
  );
}
