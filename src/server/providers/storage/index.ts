import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * Private document storage. Keys are opaque (`org/<orgId>/doc/<docId>/v<n>-<random>`); objects are never public.
 * - local: files under LOCAL_STORAGE_DIR, served only through the authorized download route (development).
 * - s3:    private bucket (Block Public Access, SSE-KMS); downloads use short-lived presigned URLs.
 */
export interface StoredObject { key: string; sizeBytes: number }

export interface StorageProvider {
  readonly name: "local" | "s3";
  put(key: string, body: Buffer, contentType: string): Promise<StoredObject>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  /** Short-lived URL for the browser. Local returns null: the app streams the file after authorization. */
  signedDownloadUrl(key: string, opts: { fileName: string; contentType: string; inline: boolean; expiresInSeconds: number }): Promise<string | null>;
}

export const SIGNED_URL_TTL_SECONDS = 300;

class LocalStorage implements StorageProvider {
  readonly name = "local" as const;
  private root = path.resolve(process.env.LOCAL_STORAGE_DIR ?? ".storage", "documents");
  private file(key: string) {
    if (!/^[A-Za-z0-9/_.-]+$/.test(key) || key.includes("..")) throw new Error("Invalid storage key");
    return path.join(this.root, key);
  }
  async put(key: string, body: Buffer) {
    const f = this.file(key);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, body, { flag: "wx" });
    return { key, sizeBytes: body.length };
  }
  async get(key: string) {
    return readFile(this.file(key));
  }
  async delete(key: string) {
    await rm(this.file(key), { force: true });
  }
  async signedDownloadUrl() {
    return null;
  }
}

class S3Storage implements StorageProvider {
  readonly name = "s3" as const;
  private client = new S3Client({ region: process.env.AWS_REGION ?? "us-east-1" });
  constructor(private bucket: string, private kmsKeyId: string | undefined) {}
  async put(key: string, body: Buffer, contentType: string) {
    await this.client.send(new PutObjectCommand({
      Bucket: this.bucket, Key: key, Body: body, ContentType: contentType,
      ServerSideEncryption: this.kmsKeyId ? "aws:kms" : "AES256", SSEKMSKeyId: this.kmsKeyId,
      IfNoneMatch: "*",
    }));
    return { key, sizeBytes: body.length };
  }
  async get(key: string) {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return Buffer.from(await res.Body!.transformToByteArray());
  }
  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
  async signedDownloadUrl(key: string, o: { fileName: string; contentType: string; inline: boolean; expiresInSeconds: number }) {
    const disposition = `${o.inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(o.fileName)}`;
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseContentDisposition: disposition, ResponseContentType: o.contentType }), { expiresIn: o.expiresInSeconds });
  }
}

let instance: StorageProvider | undefined;
export function getStorage(): StorageProvider {
  if (instance) return instance;
  const name = process.env.STORAGE_PROVIDER ?? "local";
  if (name === "s3") {
    const bucket = process.env.S3_DOCUMENTS_BUCKET;
    if (!bucket) throw new Error("S3_DOCUMENTS_BUCKET is required when STORAGE_PROVIDER=s3");
    instance = new S3Storage(bucket, process.env.S3_KMS_KEY_ID || undefined);
  } else {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_STORAGE_IN_PRODUCTION !== "true") {
      throw new Error("Local document storage is disabled in production. Set STORAGE_PROVIDER=s3.");
    }
    instance = new LocalStorage();
  }
  return instance;
}
export function __setStorageForTests(s: StorageProvider | undefined) {
  instance = s;
}

/** Short-lived signed token for the local download route (mirrors S3 presigned URL expiry). */
function secret() {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is required");
  return s;
}
export function signDownloadToken(versionId: string, inline: boolean, ttlSeconds = SIGNED_URL_TTL_SECONDS, now = Date.now()) {
  const exp = Math.floor(now / 1000) + ttlSeconds;
  const payload = `${versionId}.${inline ? 1 : 0}.${exp}`;
  const sig = createHmac("sha256", secret()).update(`dl:${payload}`).digest("base64url");
  return `${payload}.${sig}`;
}
export function verifyDownloadToken(token: string, now = Date.now()): { versionId: string; inline: boolean } | null {
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [versionId, inl, exp, sig] = parts;
  const expected = createHmac("sha256", secret()).update(`dl:${versionId}.${inl}.${exp}`).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (Number(exp) * 1000 < now) return null;
  return { versionId, inline: inl === "1" };
}
