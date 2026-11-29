import { z } from "zod";
import { listingUrlSchema } from "./listing-import";

export const LISTING_TEXT_MIN = 80;
export const LISTING_TEXT_MAX = 12_000;

export function normalizeListingText(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[\t ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const listingAnalysisInputSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Zadejte platnou e-mailovou adresu.")
    .max(320, "E-mail je příliš dlouhý."),
  listingText: z
    .string()
    .transform(normalizeListingText)
    .pipe(
      z
        .string()
        .max(LISTING_TEXT_MAX, `Inzerát může mít nejvýše ${LISTING_TEXT_MAX} znaků.`),
    ),
  listingUrl: z.union([z.literal(""), listingUrlSchema]).optional().default(""),
  consent: z.boolean().refine((value) => value, "Pro spuštění analýzy je potřeba souhlas."),
}).superRefine((data, context) => {
  if (!data.listingUrl && data.listingText.length < LISTING_TEXT_MIN) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["listingText"], message: `Vložte alespoň ${LISTING_TEXT_MIN} znaků z inzerátu nebo odkaz na inzerát.` });
  }
});

export const listingAnalysisResultSchema = z
  .object({
    summary: z.string().trim().min(1).max(1200),
    riskLevel: z.enum(["low", "medium", "high"]),
    warnings: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(160),
            explanation: z.string().trim().min(1).max(700),
            severity: z.enum(["low", "medium", "high"]),
          })
          .strict(),
      )
      .max(8),
    missingInformation: z.array(z.string().trim().min(1).max(300)).max(10),
    sellerQuestions: z.array(z.string().trim().min(1).max(300)).min(3).max(12),
  })
  .strict();

export type ListingAnalysisInput = z.infer<typeof listingAnalysisInputSchema>;
export type ListingAnalysisResult = z.infer<typeof listingAnalysisResultSchema>;

export const LISTING_ANALYSIS_JSON_SCHEMA = {
  type: "object",
  properties: {
    summary: {
      type: "string",
      description: "Stručné shrnutí v češtině, maximálně 3 věty. Odděl fakta od domněnek.",
    },
    riskLevel: {
      type: "string",
      enum: ["low", "medium", "high"],
      description: "Míra obezřetnosti podle varovných signálů a úplnosti inzerátu, ne technický stav vozu.",
    },
    warnings: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          explanation: { type: "string" },
          severity: { type: "string", enum: ["low", "medium", "high"] },
        },
        required: ["title", "explanation", "severity"],
        additionalProperties: false,
      },
    },
    missingInformation: {
      type: "array",
      maxItems: 10,
      items: { type: "string" },
    },
    sellerQuestions: {
      type: "array",
      minItems: 3,
      maxItems: 12,
      items: { type: "string" },
    },
  },
  required: ["summary", "riskLevel", "warnings", "missingInformation", "sellerQuestions"],
  additionalProperties: false,
} as const;

export function parseListingAnalysisResult(raw: string): ListingAnalysisResult {
  const json: unknown = JSON.parse(raw);
  return listingAnalysisResultSchema.parse(json);
}
