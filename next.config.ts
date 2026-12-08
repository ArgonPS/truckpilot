import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  // Self-contained server bundle for the production container (see Dockerfile).
  output: "standalone",
  // Cache Components is intentionally off for the MVP: most routes are
  // per-request, tenant-scoped reads. See docs/ARCHITECTURE.md.
  poweredByHeader: false,
  experimental: {
    authInterrupts: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The human-delivered services catalogue was discontinued in Phase 4 (self-service model).
  async redirects() {
    return [
      { source: "/services", destination: "/features", permanent: false },
      { source: "/services/:slug*", destination: "/features", permanent: false },
    ];
  },
  async headers() {
    // Document previews (same-origin PDF/image frames) are served from /api/files with SAMEORIGIN framing.
    return [
      { source: "/((?!api/files/).*)", headers: securityHeaders },
      { source: "/api/files/:path*", headers: securityHeaders.filter((h) => h.key !== "X-Frame-Options") },
    ];
  },
};

export default nextConfig;
