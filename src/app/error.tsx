"use client";
import { Button } from "@/components/ui/button";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <h1 className="text-2xl font-bold text-primary">Something went wrong</h1>
      <p className="mt-2 text-muted-foreground">Please try again. If the problem continues, contact support.</p>
      <Button className="mt-6" onClick={reset}>Try again</Button>
    </main>
  );
}
