import type { AggregatorListing } from "./aggregator";
import { LISTING_TEXT_MAX } from "./listing-analysis";

/** Only source-advertised facts; tracking history is not seller testimony. */
export function aggregatorAnalysisText(listing: AggregatorListing): string {
  return [
    `Inzerát: ${listing.title}`,
    `Cena: ${listing.price_czk == null ? "neuvedena" : `${listing.price_czk} Kč`}`,
    `Rok výroby: ${listing.year ?? "neuveden"}`,
    `Nájezd: ${listing.mileage_km == null ? "neuveden" : `${listing.mileage_km} km`}`,
    `Palivo: ${listing.fuel ?? "neuvedeno"}`,
    `Výkon: ${listing.power_kw == null ? "neuveden" : `${listing.power_kw} kW`}`,
    `Převodovka: ${listing.transmission ?? "neuvedena"}`,
    `Lokalita: ${listing.locality ?? "neuvedena"}`,
    "Dostupný úryvek inzerátu (nemusí být úplný):",
    listing.snippet ?? "Popis není ve výpisu dostupný.",
  ].join("\n").slice(0, LISTING_TEXT_MAX);
}