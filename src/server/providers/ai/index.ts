import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";

/**
 * AI provider. Suggestions only: nothing an AI returns is applied without a person confirming it.
 * - anthropic: Claude via the Anthropic API (ANTHROPIC_API_KEY). Inputs are not used for training under
 *              Anthropic's commercial terms; see docs/SECURITY.md.
 * - mock:      development/test only, returns canned output flagged isTestData. Refused in production.
 * - disabled:  default. AI features show as unavailable.
 */
export const AI_CATEGORIES = ["CDL", "MEDICAL_CERTIFICATE", "DRIVER_QUALIFICATION", "VEHICLE_REGISTRATION", "INSURANCE", "INSPECTION_REPORT", "MAINTENANCE_RECORD", "OPERATING_AUTHORITY", "TAX_REGISTRATION", "SAFETY_AUDIT", "TRAINING_CERTIFICATE", "GENERAL"] as const;

export const documentSuggestionSchema = z.object({
  category: z.enum(AI_CATEGORIES).describe("The best matching category. GENERAL when unsure."),
  title: z.string().describe("A short descriptive title, under 80 characters, without personal identifiers such as license or account numbers."),
  expiresOn: z.string().nullable().describe("Expiration date printed on the document as YYYY-MM-DD, or null if none is clearly printed."),
  issuedOn: z.string().nullable().describe("Issue or effective date printed on the document as YYYY-MM-DD, or null."),
  confidence: z.enum(["high", "medium", "low"]).describe("How confident you are in the category and dates."),
  note: z.string().describe("One short sentence a user can check, e.g. where the expiration date appears. Empty if nothing to add."),
});
export type DocumentSuggestion = z.infer<typeof documentSuggestionSchema>;

export const supportAnswerSchema = z.object({
  answerable: z.boolean().describe("False when the provided articles do not contain the answer."),
  answer: z.string().describe("Answer in plain language using only the provided articles. If not answerable, say so briefly."),
  articleIds: z.array(z.string()).describe("IDs of the articles the answer relies on."),
});
export type SupportAnswer = z.infer<typeof supportAnswerSchema>;

export type AiResult<T> = { data: T; model: string; isTestData: boolean; inputTokens: number; outputTokens: number };

export class AiUnavailableError extends Error {
  constructor(message = "AI features are not available right now.") {
    super(message);
    this.name = "AiError";
  }
}

export interface AiProvider {
  readonly name: "anthropic" | "mock" | "disabled";
  classifyDocument(input: { bytes: Buffer; mimeType: string; fileName: string }): Promise<AiResult<DocumentSuggestion>>;
  answerSupport(input: { question: string; articles: { id: string; title: string; body: string; kind: string; sources: string[] }[] }): Promise<AiResult<SupportAnswer>>;
}

export const AI_MAX_BYTES = 10 * 1024 * 1024;
export const AI_MIME_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

const DOC_SYSTEM = `You classify trucking company records uploaded to a compliance record-keeping app.
Return the document category, a short title, and dates that are clearly printed on the document.
Never guess a date: if no expiration date is clearly printed, return null. Do not include personal identifiers (license, account, policy or Social Security numbers) in the title or note.
Your output is a suggestion that a person will review before it is saved.`;

const SUPPORT_SYSTEM = `You are the help assistant for TruckPilot Pro, self-service trucking compliance record-keeping software. TruckPilot Pro is not a government agency and does not give legal advice.
Answer ONLY from the help articles provided in the user turn. If they don't contain the answer, set answerable to false and say you don't know, and suggest contacting support.
Never state regulatory requirements, deadlines, penalties or fines that are not in a provided article. For regulatory questions, mention that the official source is the eCFR (ecfr.gov) or FMCSA (fmcsa.dot.gov).
Keep answers under 180 words. Plain text, no markdown headings.`;

class AnthropicAi implements AiProvider {
  readonly name = "anthropic" as const;
  private client = new Anthropic({ maxRetries: 2, timeout: 120_000 });

  async classifyDocument({ bytes, mimeType, fileName }: { bytes: Buffer; mimeType: string; fileName: string }) {
    const data = bytes.toString("base64");
    const block = mimeType === "application/pdf"
      ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data } }
      : { type: "image" as const, source: { type: "base64" as const, media_type: mimeType as "image/jpeg" | "image/png" | "image/webp", data } };
    const res = await this.client.beta.messages.parse({
      model: MODEL,
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(documentSuggestionSchema) },
      system: DOC_SYSTEM,
      messages: [{ role: "user", content: [block, { type: "text", text: `File name: ${fileName.slice(0, 120)}\nClassify this document.` }] }],
    });
    if (res.stop_reason === "refusal" || !res.parsed_output) throw new AiUnavailableError("The document couldn't be analyzed.");
    return { data: res.parsed_output, model: res.model, isTestData: false, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
  }

  async answerSupport({ question, articles }: Parameters<AiProvider["answerSupport"]>[0]) {
    const docs = articles.map((a) => `<article id="${a.id}" kind="${a.kind}">\n<title>${a.title}</title>\n${a.body}\n${a.sources.length ? `<sources>${a.sources.join(" ")}</sources>` : ""}\n</article>`).join("\n\n");
    const res = await this.client.beta.messages.parse({
      model: MODEL,
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(supportAnswerSchema) },
      system: [{ type: "text", text: SUPPORT_SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: `<articles>\n${docs || "(no matching articles)"}\n</articles>\n\nQuestion: ${question}` }],
    });
    if (res.stop_reason === "refusal" || !res.parsed_output) throw new AiUnavailableError("The assistant couldn't answer that.");
    const ids = new Set(articles.map((a) => a.id));
    const out = res.parsed_output;
    return { data: { ...out, articleIds: out.articleIds.filter((i) => ids.has(i)) }, model: res.model, isTestData: false, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
  }
}

class MockAi implements AiProvider {
  readonly name = "mock" as const;
  async classifyDocument({ fileName }: { fileName: string }) {
    const f = fileName.toLowerCase();
    const category = f.includes("med") ? "MEDICAL_CERTIFICATE" : f.includes("insur") ? "INSURANCE" : f.includes("reg") ? "VEHICLE_REGISTRATION" : "GENERAL";
    const exp = new Date(Date.now() + 200 * 86_400_000).toISOString().slice(0, 10);
    return { data: { category, title: `Test suggestion for ${fileName.slice(0, 40)}`, expiresOn: category === "GENERAL" ? null : exp, issuedOn: null, confidence: "low", note: "Test data from the mock AI provider." } as DocumentSuggestion, model: "mock", isTestData: true, inputTokens: 0, outputTokens: 0 };
  }
  async answerSupport({ articles }: Parameters<AiProvider["answerSupport"]>[0]) {
    const a = articles[0];
    return { data: a ? { answerable: true, answer: `Test answer based on "${a.title}".`, articleIds: [a.id] } : { answerable: false, answer: "I don't know. Please contact support.", articleIds: [] }, model: "mock", isTestData: true, inputTokens: 0, outputTokens: 0 };
  }
}

class DisabledAi implements AiProvider {
  readonly name = "disabled" as const;
  async classifyDocument(): Promise<never> {
    throw new AiUnavailableError();
  }
  async answerSupport(): Promise<never> {
    throw new AiUnavailableError();
  }
}

let instance: AiProvider | null = null;
export function getAi(): AiProvider {
  if (instance) return instance;
  const name = process.env.AI_PROVIDER ?? "disabled";
  if (name === "anthropic") {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error("AI_PROVIDER=anthropic needs ANTHROPIC_API_KEY");
    instance = new AnthropicAi();
  } else if (name === "mock") {
    if (process.env.NODE_ENV === "production") throw new Error("The mock AI provider is not allowed in production");
    instance = new MockAi();
  } else instance = new DisabledAi();
  return instance;
}

export function aiEnabled() {
  try {
    return getAi().name !== "disabled";
  } catch {
    return false;
  }
}

/** Tests only. */
export function setAiProviderForTests(p: AiProvider | null) {
  instance = p;
}
