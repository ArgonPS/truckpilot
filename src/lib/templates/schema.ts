import { z } from "zod";

/** Structured template body, rendered to a fill-in PDF on download. Admin-editable as JSON. */
export const templateBodySchema = z.object({
  intro: z.string().max(2000).default(""),
  sections: z.array(z.object({
    heading: z.string().min(1).max(120),
    text: z.string().max(3000).optional(),
    fields: z.array(z.object({ label: z.string().min(1).max(120), lines: z.number().int().min(1).max(8).default(1) })).max(30).optional(),
    table: z.object({ columns: z.array(z.string().min(1).max(40)).min(1).max(8), rows: z.number().int().min(1).max(40) }).optional(),
    checklist: z.array(z.string().min(1).max(200)).max(40).optional(),
  })).min(1).max(20),
  signature: z.boolean().default(false),
});
export type TemplateBody = z.infer<typeof templateBodySchema>;

export const TEMPLATE_NOTICE = "Sample form to adapt to your operation. It is not legal advice and does not by itself meet any regulatory requirement. Check the current rules on ecfr.gov and fmcsa.dot.gov.";
