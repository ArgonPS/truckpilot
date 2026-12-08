import "server-only";
import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { logger } from "@/lib/logger";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Used by the provider for idempotency where supported. */
  idempotencyKey?: string;
}

export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<{ id: string }>;
}

/** Development provider: logs the email instead of sending it. Keeps an in-memory outbox for tests. */
class ConsoleEmailProvider implements EmailProvider {
  readonly name = "console";
  static outbox: EmailMessage[] = [];
  async send(message: EmailMessage) {
    ConsoleEmailProvider.outbox.push(message);
    if (ConsoleEmailProvider.outbox.length > 100) ConsoleEmailProvider.outbox.shift();
    // Development only: a local JSON-lines outbox lets developers and E2E tests open
    // verification/reset links. Never enabled in production.
    if (process.env.NODE_ENV !== "production") {
      try {
        const dir = path.resolve(process.env.LOCAL_STORAGE_DIR ?? ".storage");
        mkdirSync(dir, { recursive: true });
        appendFileSync(path.join(dir, "dev-outbox.jsonl"), JSON.stringify({ ...message, sentAt: new Date().toISOString() }) + "\n");
      } catch {
        /* best effort */
      }
    }
    // Intentionally prints links so developers can click verification/reset links locally.
    if (process.env.NODE_ENV !== "test") {
      console.log(`\n📧 [dev email] to=${message.to} subject="${message.subject}"\n${message.text}\n`);
    }
    return { id: `console-${Date.now()}` };
  }
}

/** Amazon SES adapter is added in Phase 3 together with the AWS SDK dependency. */
class UnconfiguredEmailProvider implements EmailProvider {
  constructor(readonly name: string) {}
  async send(message: EmailMessage): Promise<{ id: string }> {
    logger.error("email.provider_unconfigured", { provider: this.name, subject: message.subject });
    throw new Error(`Email provider "${this.name}" is not configured`);
  }
}

let provider: EmailProvider | undefined;

export function getEmailProvider(): EmailProvider {
  if (provider) return provider;
  const name = process.env.EMAIL_PROVIDER ?? "console";
  if (name === "console" && process.env.NODE_ENV === "production") {
    throw new Error("EMAIL_PROVIDER=console is not allowed in production");
  }
  provider = name === "console" ? new ConsoleEmailProvider() : new UnconfiguredEmailProvider(name);
  return provider;
}

export function getDevOutbox(): readonly EmailMessage[] {
  return ConsoleEmailProvider.outbox;
}
