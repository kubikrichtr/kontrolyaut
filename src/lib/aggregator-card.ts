import { daysOnMarket, type AggregatorListing } from "./aggregator";

/** Labels describe observed data, never a claim about the car's condition. */
export function listingCardHighlights(listing: Pick<AggregatorListing, "first_price_czk" | "price_czk" | "posted_on" | "first_seen_at" | "removed_at">, now: Date) {
  const age = now.getTime() - Date.parse(listing.first_seen_at);
  return {
    discount: listing.first_price_czk != null && listing.price_czk != null ? Math.max(0, listing.first_price_czk - listing.price_czk) : 0,
    newlyAdded: !listing.removed_at && age >= 0 && age < 2 * 86_400_000,
    longOnMarket: !listing.removed_at && daysOnMarket(listing, now) >= 30,
  };
}