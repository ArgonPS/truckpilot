import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireOrgContext } from "@/server/auth/session";
import { getCertificateForMember } from "@/server/modules/academy";
import { NotFoundError } from "@/server/modules/scope";
import { PrintButton } from "@/components/app/print-button";
import { brand } from "@/config/brand";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Completion record" };

export default async function CertificatePage({ params }: PageProps<"/app/academy/certificates/[id]">) {
  const ctx = await requireOrgContext("training:access");
  const { id } = await params;
  let cert;
  try { cert = await getCertificateForMember(ctx, id); } catch (e) { if (e instanceof NotFoundError) notFound(); throw e; }
  const verifyUrl = `${brand.url}/certificates/${cert.verificationCode}`;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex justify-end print:hidden"><PrintButton /></div>
      <div className="rounded-2xl border-4 border-double border-primary/30 bg-card p-10 text-center" data-testid="certificate">
        <p className="text-xs tracking-widest text-muted-foreground uppercase">{brand.name} Training Academy</p>
        <h1 className="mt-4 text-3xl font-bold text-primary">Course completion record</h1>
        <p className="mt-6 text-sm text-muted-foreground">This records that</p>
        <p className="mt-1 text-2xl font-semibold">{cert.user.name}</p>
        <p className="mt-1 text-sm text-muted-foreground">of {cert.organization.name}</p>
        <p className="mt-4 text-sm text-muted-foreground">completed the lessons and passed the quizzes of</p>
        <p className="mt-1 text-xl font-semibold text-primary">{cert.course.title}</p>
        <p className="mt-4 text-sm">on {formatDate(cert.issuedAt)}</p>
        <p className="mt-8 text-xs text-muted-foreground">Verify at {verifyUrl}</p>
        <p className="mt-2 text-xs text-muted-foreground">Issued by {brand.name}, a private company. This is a record of training completion, not a government certification, license or endorsement.</p>
      </div>
    </div>
  );
}
