import "server-only";
import net from "node:net";
import { GetObjectTaggingCommand, S3Client } from "@aws-sdk/client-s3";

/**
 * Malware scanning. A file is only downloadable once a scanner reports it CLEAN.
 * - clamav:    synchronous scan through a clamd daemon (CLAMAV_HOST/CLAMAV_PORT, INSTREAM protocol).
 * - guardduty: Amazon GuardDuty Malware Protection for S3 scans each new object and tags it
 *              (GuardDutyMalwareScanStatus). Results are collected by the scan-documents job.
 * - dev:       development/test only. Detects the EICAR test signature; everything else is CLEAN.
 *              Refused in production.
 */
export type ScanResult = { status: "CLEAN" | "INFECTED" | "FAILED" | "PENDING"; detail?: string };

export interface MalwareScanner {
  readonly name: "clamav" | "guardduty" | "dev";
  /** Scan bytes synchronously, or return PENDING when the result arrives asynchronously. */
  scan(input: { key: string; body: Buffer }): Promise<ScanResult>;
  /** Asynchronous scanners: look up the result for a stored object. */
  poll?(key: string): Promise<ScanResult>;
}

const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

class DevScanner implements MalwareScanner {
  readonly name = "dev" as const;
  async scan({ body }: { body: Buffer }): Promise<ScanResult> {
    return body.includes(Buffer.from(EICAR)) ? { status: "INFECTED", detail: "EICAR-Test-Signature" } : { status: "CLEAN", detail: "dev scanner (not a real malware scan)" };
  }
}

class ClamAvScanner implements MalwareScanner {
  readonly name = "clamav" as const;
  constructor(private host: string, private port: number, private timeoutMs = 30_000) {}
  scan({ body }: { body: Buffer }): Promise<ScanResult> {
    return new Promise((resolve) => {
      const sock = net.createConnection({ host: this.host, port: this.port });
      let out = "";
      const done = (r: ScanResult) => { sock.destroy(); resolve(r); };
      sock.setTimeout(this.timeoutMs, () => done({ status: "FAILED", detail: "clamd timeout" }));
      sock.on("error", (e) => done({ status: "FAILED", detail: `clamd error: ${e.message}` }));
      sock.on("data", (d) => { out += d.toString(); });
      sock.on("end", () => {
        const reply = out.replace(/\0/g, "").trim();
        if (/: OK$/.test(reply)) done({ status: "CLEAN", detail: "clamav" });
        else if (/FOUND$/.test(reply)) done({ status: "INFECTED", detail: reply.replace(/^stream: /, "").replace(/ FOUND$/, "") });
        else done({ status: "FAILED", detail: reply.slice(0, 200) || "empty clamd reply" });
      });
      sock.on("connect", () => {
        sock.write("zINSTREAM\0");
        for (let i = 0; i < body.length; i += 64 * 1024) {
          const chunk = body.subarray(i, i + 64 * 1024);
          const len = Buffer.alloc(4);
          len.writeUInt32BE(chunk.length);
          sock.write(len);
          sock.write(chunk);
        }
        sock.write(Buffer.alloc(4));
      });
    });
  }
}

class GuardDutyScanner implements MalwareScanner {
  readonly name = "guardduty" as const;
  private client = new S3Client({ region: process.env.AWS_REGION ?? "us-east-1" });
  constructor(private bucket: string) {}
  async scan(): Promise<ScanResult> {
    return { status: "PENDING" };
  }
  async poll(key: string): Promise<ScanResult> {
    const res = await this.client.send(new GetObjectTaggingCommand({ Bucket: this.bucket, Key: key }));
    const tag = res.TagSet?.find((t) => t.Key === "GuardDutyMalwareScanStatus")?.Value;
    if (!tag) return { status: "PENDING" };
    if (tag === "NO_THREATS_FOUND") return { status: "CLEAN", detail: "guardduty" };
    if (tag === "THREATS_FOUND") return { status: "INFECTED", detail: "guardduty: threats found" };
    return { status: "FAILED", detail: `guardduty: ${tag}` };
  }
}

let instance: MalwareScanner | undefined;
export function getScanner(): MalwareScanner {
  if (instance) return instance;
  const name = process.env.MALWARE_SCANNER ?? (process.env.NODE_ENV === "production" ? "" : "dev");
  if (name === "clamav") instance = new ClamAvScanner(process.env.CLAMAV_HOST ?? "127.0.0.1", Number(process.env.CLAMAV_PORT ?? 3310));
  else if (name === "guardduty") {
    const bucket = process.env.S3_DOCUMENTS_BUCKET;
    if (!bucket) throw new Error("S3_DOCUMENTS_BUCKET is required for the GuardDuty scanner");
    instance = new GuardDutyScanner(bucket);
  } else if (name === "dev" && process.env.NODE_ENV !== "production") instance = new DevScanner();
  else throw new Error("No malware scanner configured. Set MALWARE_SCANNER to clamav or guardduty.");
  return instance;
}
export function __setScannerForTests(s: MalwareScanner | undefined) {
  instance = s;
}
export const EICAR_TEST_STRING = EICAR;
