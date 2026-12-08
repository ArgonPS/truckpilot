# Production image for the TruckPilot web app (Next.js standalone output). Build only; nothing here
# deploys anything. See docs/DEPLOYMENT.md.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN corepack enable
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_* values are compiled into the bundle, so they must be present at build time.
# Render passes service environment variables to `docker build` as build args.
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_BRAND_NAME
ARG NEXT_PUBLIC_SUPPORT_EMAIL
ARG NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_GTM_ID
ARG NEXT_PUBLIC_GA4_ID
ARG NEXT_PUBLIC_GOOGLE_ADS_ID
ARG NEXT_PUBLIC_GOOGLE_ADS_LEAD_LABEL
ARG NEXT_PUBLIC_GOOGLE_ADS_PURCHASE_LABEL
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm exec prisma generate && pnpm build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN useradd --system --uid 1001 nextjs
COPY --from=build --chown=nextjs /app/.next/standalone ./
COPY --from=build --chown=nextjs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs /app/public ./public
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]

# Migration/one-off task image: same sources, runs `prisma migrate deploy` (and census imports).
FROM build AS tasks
ENV NODE_ENV=production
CMD ["pnpm", "db:deploy"]

# Render image (the LAST stage, because Render builds the final stage of the Dockerfile).
# Holds the standalone server plus the Prisma CLI and migrations, so Render's pre-deploy command
# (`pnpm db:deploy`) and one-off shell commands (seed, census import) run in the same image.
FROM build AS render
# OpenSSL lets the Prisma CLI (migrations) detect the TLS library.
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 HOME=/tmp CHECKPOINT_DISABLE=1 \
    PATH=/app/node_modules/.bin:$PATH
RUN cp -r .next/static .next/standalone/.next/static && cp -r public .next/standalone/public \
  && useradd --system --uid 1001 nextjs \
  && chown -R nextjs /app/node_modules/.pnpm/@prisma+engines@* /app/.next/standalone
USER nextjs
EXPOSE 3000
CMD ["node", ".next/standalone/server.js"]
