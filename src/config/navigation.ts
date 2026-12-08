export const marketingNav = [
  { href: "/features", label: "Features" },
  {
    label: "Solutions",
    items: [
      { href: "/owner-operators", label: "Owner-operators", description: "Run your own authority with confidence" },
      { href: "/small-fleets", label: "Small fleets", description: "Drivers, vehicles and files in one place" },
      { href: "/new-trucking-companies", label: "New trucking companies", description: "Set up the right records from day one" },
      { href: "/safety-audit-preparation", label: "Safety audit preparation", description: "Organize the records auditors ask for" },
      { href: "/driver-qualification-files", label: "Driver qualification files", description: "Checklists and expiration tracking" },
      { href: "/dot-compliance-training", label: "Compliance training", description: "Plain-English courses for your team" },
    ],
  },
  { href: "/pricing", label: "Pricing" },
  { href: "/services", label: "Services" },
  { href: "/resources", label: "Resources" },
] as const;

export const footerNav = [
  { title: "Product", links: [["/features", "Features"], ["/pricing", "Pricing"], ["/dot-lookup", "USDOT lookup"], ["/assessment", "Free assessment"], ["/services", "Services"]] },
  { title: "Solutions", links: [["/owner-operators", "Owner-operators"], ["/small-fleets", "Small fleets"], ["/new-trucking-companies", "New companies"], ["/safety-audit-preparation", "Audit preparation"], ["/driver-qualification-files", "DQ files"], ["/dot-compliance-training", "Training"]] },
  { title: "Company", links: [["/about", "About"], ["/contact", "Contact"], ["/faq", "FAQ"], ["/resources", "Resources"]] },
  { title: "Legal", links: [["/terms", "Terms of service"], ["/privacy", "Privacy policy"], ["/refund-policy", "Refund & cancellation"]] },
] as const;
