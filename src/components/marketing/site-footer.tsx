import Link from "next/link";
import { CookiePreferencesLink } from "@/components/analytics/consent-and-tags";
import { Logo } from "@/components/logo";
import { brand } from "@/config/brand";
import { footerNav } from "@/config/navigation";

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-primary text-primary-foreground">
      <div className="container-page grid gap-10 py-14 md:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div className="space-y-4">
          <Logo inverted />
          <p className="max-w-xs text-sm text-white/70">{brand.description}</p>
          <p className="text-sm text-white/70">
            <a className="underline-offset-4 hover:underline" href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a>
          </p>
        </div>
        {footerNav.map((col) => (
          <div key={col.title}>
            <h2 className="text-sm font-semibold">{col.title}</h2>
            <ul className="mt-3 space-y-2 text-sm text-white/70">
              {col.links.map(([href, label]) => (
                <li key={href}><Link href={href} className="hover:text-white">{label}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="container-page space-y-3 py-6 text-xs leading-relaxed text-white/60">
          <p data-testid="independence-notice"><strong className="text-white/80">Independent private service.</strong> {brand.independenceNotice}</p>
          <p>Information on this site is general and educational, not legal advice. TruckPilot Pro does not guarantee audit, inspection or registration outcomes.</p>
          <p>© {new Date().getFullYear()} {brand.legalName}. All rights reserved. · <CookiePreferencesLink className="underline hover:text-white" /></p>
        </div>
      </div>
    </footer>
  );
}
