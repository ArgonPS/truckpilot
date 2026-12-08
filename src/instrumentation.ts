import type { Instrumentation } from "next";

/** Server error hook: logs and (optionally) forwards uncaught request errors. See src/server/monitoring.ts. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("@/server/monitoring");
  await reportError(error, { route: context.routePath, method: request.method, kind: context.routeType, digest: (error as { digest?: string }).digest });
};
