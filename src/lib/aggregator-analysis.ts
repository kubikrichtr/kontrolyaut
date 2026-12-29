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

/** Order prefill: names the car and marks the aggregator as the lead's origin. */
export function aggregatorBookingVehicle(listing: AggregatorListing): { carName: string; carUrl: string; summary: string; city: string } {
  const facts = [
    listing.price_czk == null ? null : `${listing.price_czk.toLocaleString("cs-CZ").replace(/\s/g, " ")} Kč`,
    listing.year == null ? null : `rok ${listing.year}`,
    listing.mileage_km == null ? null : `${listing.mileage_km.toLocaleString("cs-CZ").replace(/\s/g, " ")} km`,
    listing.locality,
    listing.source_name,
  ].filter(Boolean);
  return {
    carName: listing.title.slice(0, 200),
    city: (listing.locality ?? "").trim().slice(0, 100),
    // A bare site address (TipCars) is not a link to the ad itself.
    carUrl: /^https:\/\/[^/]+\/?$/.test(listing.url) || listing.url.length > 500 ? "" : listing.url,
    summary: `Objednáno ze srovnávače: ${listing.title.slice(0, 200)} (${facts.join(", ")})`,
  };
}
