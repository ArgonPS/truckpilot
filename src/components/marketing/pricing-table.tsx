import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckList } from "./sections";
import { formatCents } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface PricingPlan {
  key: string; name: string; tagline: string | null; monthlyPriceCents: number; annualPriceCents: number | null;
  includedVehicles: number; includedDrivers: number; extraVehicleCents: number; extraDriverCents: number; featureBullets: string[]; isPurchasable: boolean; highlight: boolean;
}

export function PricingTable({ plans }: { plans: PricingPlan[] }) {
  if (plans.length === 0) {
    return <p className="mt-10 text-center text-muted-foreground">Plans are being updated. Please check back shortly.</p>;
  }
  return (
    <div className={cn("mt-12 grid gap-6", plans.length === 1 ? "mx-auto max-w-lg" : "lg:grid-cols-3")}>
      {plans.map((plan) => (
        <div
          key={plan.key}
          data-testid={`plan-${plan.key}`}
          className={cn("relative flex flex-col rounded-2xl border bg-card p-7", plan.highlight && plans.length > 1 && "border-accent shadow-lg ring-1 ring-accent", plans.length === 1 && "border-accent shadow-lg ring-1 ring-accent")}
        >
          {plan.highlight && plans.length > 1 && <Badge variant="accent" className="absolute -top-3 left-7 bg-accent text-white">Most popular</Badge>}
          <h3 className="text-lg font-semibold text-primary">{plan.name}</h3>
          {plan.tagline && <p className="mt-1 text-sm text-muted-foreground">{plan.tagline}</p>}
          <p className="mt-5 flex items-baseline gap-1">
            <span className="text-4xl font-bold tracking-tight text-primary">{formatCents(plan.monthlyPriceCents)}</span>
            <span className="text-sm text-muted-foreground">/month</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Billed monthly. Includes {plan.includedVehicles} truck{plan.includedVehicles === 1 ? "" : "s"} and {plan.includedDrivers} driver{plan.includedDrivers === 1 ? "" : "s"}.
            {plan.extraVehicleCents > 0 && ` Additional vehicles ${formatCents(plan.extraVehicleCents)}/mo each.`}
            {plan.extraDriverCents > 0 && ` Additional drivers ${formatCents(plan.extraDriverCents)}/mo each.`}
          </p>
          <div className="mt-6">
            {plan.isPurchasable ? (
              <Button className="w-full" variant={plan.highlight ? "accent" : "default"} asChild>
                <Link href={`/register?plan=${plan.key}`}>Get started — {formatCents(plan.monthlyPriceCents)}/month</Link>
              </Button>
            ) : (
              <Button className="w-full" variant="outline" asChild>
                <Link href="/contact?topic=larger-fleet">Join the larger-fleet waitlist</Link>
              </Button>
            )}
            {!plan.isPurchasable && <p className="mt-2 text-center text-xs text-muted-foreground">Not yet available for purchase.</p>}
            {plan.isPurchasable && plan.extraVehicleCents === 0 && plan.extraDriverCents === 0 && (
              <p className="mt-2 text-center text-xs text-muted-foreground"><Link href="/contact?topic=larger-fleet" className="underline">More than this fleet size? Join the waitlist.</Link></p>
            )}
          </div>
          <CheckList items={plan.featureBullets} className="mt-7" />
        </div>
      ))}
    </div>
  );
}
