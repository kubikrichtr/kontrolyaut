import { z } from "zod";

// Only trusted marketplace hosts are fetched, including every redirect target.
const MARKETPLACES = ["sauto.cz", "bazos.cz", "tipcars.com", "sbazar.cz", "cars-eu.cz", "autoesa.cz", "aaaauto.cz", "mobile.de", "autoscout24.com", "autoscout24.de", "autoscout24.cz"];

export function normalizeListingUrl(value: string): string {
  const url = new URL(value.trim());
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") || !MARKETPLACES.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
    throw new Error("Vložte HTTPS odkaz na inzerát ze Sauto, Bazoše, TipCars, Sbazar, CARS-EU, Auto ESA, AAA Auto, mobile.de nebo AutoScout24.");
  }
  url.hash = "";
  // A sentence-ending dot is not part of Sauto's numeric listing ID.
  if (host === "sauto.cz" || host.endsWith(".sauto.cz")) {
    url.pathname = url.pathname.replace(/(\/detail\/[^/]+\/[^/]+\/\d+)\.$/, "$1");
  }
  return url.href;
}

export const listingUrlSchema = z.string().trim().max(2048, "Odkaz je příliš dlouhý.").transform((value, context) => {
  try {
    return normalizeListingUrl(value);
  } catch (error) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: error instanceof Error ? error.message : "Vložte platný odkaz na inzerát." });
    return z.NEVER;
  }
});

export class ListingImportError extends Error {}