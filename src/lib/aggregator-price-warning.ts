import type { AggregatorListing, ListingPriceWarning } from "./aggregator";

export const LOW_PRICE_PERCENT = 30;
export const LOW_PRICE_MIN_PEERS = 5;

/** An advertised-price outlier is a reason to check, not a condition assessment. */
export function listingPriceWarning(
  listing: Pick<AggregatorListing, "brand" | "model" | "year" | "price_czk" | "status" | "removed_at">,
  benchmark: { medianPrice: number; peerCount: number } | undefined,
): ListingPriceWarning | undefined {
  if (!benchmark || listing.status !== "active" || listing.removed_at || !listing.brand || !listing.model || !listing.year
    || listing.price_czk == null || listing.price_czk <= 0 || !Number.isFinite(listing.price_czk)
    || !Number.isFinite(benchmark.medianPrice) || benchmark.medianPrice <= 0
    || !Number.isInteger(benchmark.peerCount) || benchmark.peerCount < LOW_PRICE_MIN_PEERS) return undefined;
  if (listing.price_czk * 100 > benchmark.medianPrice * (100 - LOW_PRICE_PERCENT)) return undefined;
  return { medianPrice: benchmark.medianPrice, peerCount: benchmark.peerCount, percentBelow: Math.round((1 - listing.price_czk / benchmark.medianPrice) * 100) };
}