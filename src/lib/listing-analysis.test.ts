import { describe, expect, it } from "vitest";
import {
  LISTING_TEXT_MAX,
  listingAnalysisInputSchema,
  parseListingAnalysisResult,
} from "./listing-analysis";

const validInput = {
  email: "  KUPUJICI@Example.cz ",
  listingText: `  ${"Inzerát obsahuje dostatek informací o vozu. ".repeat(4)}  `,
  consent: true,
};

const validResult = {
  summary: "Inzerát obsahuje několik nejasností, které je vhodné ověřit.",
  riskLevel: "medium",
  warnings: [
    {
      title: "Chybí servisní historie",
      explanation: "Bez servisních záznamů nelze z inzerátu ověřit pravidelnou údržbu.",
      severity: "medium",
    },
  ],
  missingInformation: ["VIN vozu"],
  sellerQuestions: [
    "Můžete poslat VIN vozu?",
    "Jaké servisní záznamy máte k dispozici?",
    "Byl vůz někdy havarovaný?",
  ],
};

describe("vstup AI analýzy inzerátu", () => {
  it("vyžaduje platný e-mail, souhlas a normalizuje text", () => {
    const result = listingAnalysisInputSchema.parse(validInput);
    expect(result.email).toBe("kupujici@example.cz");
    expect(result.listingText.startsWith("Inzerát obsahuje")).toBe(true);
    expect(result.listingText.endsWith("o vozu.")).toBe(true);
  });

  it("nepovolí analýzu bez souhlasu", () => {
    const result = listingAnalysisInputSchema.safeParse({ ...validInput, consent: false });
    expect(result.success).toBe(false);
  });

  it("nepovolí text delší než 12 000 znaků", () => {
    const result = listingAnalysisInputSchema.safeParse({
      ...validInput,
      listingText: "a".repeat(LISTING_TEXT_MAX + 1),
    });
    expect(result.success).toBe(false);
  });
});

describe("strukturovaný výsledek AI analýzy", () => {
  it("přijme varovné signály a otázky pro prodávajícího", () => {
    const result = parseListingAnalysisResult(JSON.stringify(validResult));
    expect(result.riskLevel).toBe("medium");
    expect(result.warnings[0]?.title).toBe("Chybí servisní historie");
    expect(result.sellerQuestions).toHaveLength(3);
  });

  it("odmítne neúplný nebo neočekávaný výsledek", () => {
    expect(() => parseListingAnalysisResult(JSON.stringify({ summary: "Chybí data" }))).toThrow();
    expect(() => parseListingAnalysisResult(JSON.stringify({ ...validResult, unexpected: true }))).toThrow();
  });
});
