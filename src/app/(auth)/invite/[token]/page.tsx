import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/auth/session";
import { AcceptInviteButton } from "./accept-button";

export const metadata: Metadata = { title: "Accept invitation" };

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const user = await getCurrentUser();
  const next = encodeURIComponent(`/invite/${token}`);
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-bold text-primary">You&apos;ve been invited</h1>
      {user ? (
        <>
          <p className="text-muted-foreground">You&apos;re signed in as <strong>{user.email}</strong>. The invitation must have been sent to this address.</p>
          <AcceptInviteButton token={token} />
        </>
      ) : (
        <>
          <p className="text-muted-foreground">Log in or create an account using the email address the invitation was sent to.</p>
          <Button asChild size="lg"><Link href={`/login?next=${next}`}>Log in</Link></Button>
          <Button asChild size="lg" variant="outline"><Link href={`/register?next=${next}`}>Create an account</Link></Button>
        </>
      )}
    </div>
  );
}
