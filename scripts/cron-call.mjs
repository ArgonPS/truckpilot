// Calls one /api/cron/* endpoint of the web service. Used by the Render cron jobs in render.yaml.
// Usage: node scripts/cron-call.mjs <job>   (e.g. scan-documents)
// Env: CRON_TARGET = the web service's internal host:port (or a full https:// URL), CRON_SECRET.
const job = process.argv[2];
const target = process.env.CRON_TARGET;
const secret = process.env.CRON_SECRET;
if (!job || !/^[a-z-]+$/.test(job)) throw new Error("usage: node scripts/cron-call.mjs <job>");
if (!target || !secret) throw new Error("CRON_TARGET and CRON_SECRET must be set");
const base = /^https?:\/\//.test(target) ? target : `http://${target}`;
const res = await fetch(`${base.replace(/\/$/, "")}/api/cron/${job}`, {
  method: "POST",
  headers: { authorization: `Bearer ${secret}` },
  signal: AbortSignal.timeout(10 * 60 * 1000),
});
const body = await res.text();
console.log(JSON.stringify({ job, status: res.status, body: body.slice(0, 2000) }));
if (!res.ok) process.exit(1);
