import { knownBrand, type AggregatorListing } from "./aggregator";

type Candidate = Pick<AggregatorListing, "id" | "price_czk" | "first_price_czk" | "status" | "removed_at"> & Partial<Pick<AggregatorListing, "title" | "brand">>;
export const LARGE_DISCOUNT_PERCENT = 10;
export function recommendationCategory(search: { brand?: string; model?: string }) {
  return { ...(search.brand ? { brand: search.brand } : {}), ...(search.model ? { model: search.model } : {}) };
}
export function recommendationDiscount(car: Candidate) {
  return car.first_price_czk != null && car.first_price_czk > 0 && car.price_czk != null
    ? Math.max(0, (car.first_price_czk - car.price_czk) / car.first_price_czk * 100) : 0;
}

/** SQL supplies the three cheapest and three largest discounts across the category. */
export function chooseRecommendations<T extends Candidate>(candidates: T[]): Array<{ listing: T; reason: string }> {
  const unique = [...new Map(candidates.filter((car) => {
    const titleBrand = car.title ? knownBrand(car.title) : null;
    return car.status === "active" && !car.removed_at && car.price_czk != null && car.price_czk > 0 && (!titleBrand || !car.brand || titleBrand === car.brand);
  }).map((car) => [car.id, car])).values()];
  const cheapest = [...unique].sort((a, b) => (a.price_czk ?? Infinity) - (b.price_czk ?? Infinity) || a.id.localeCompare(b.id));
  const selected = cheapest.slice(0, 2).map((listing) => ({ listing, reason: "Jedna z nejnižších cen" }));
  const discount = unique.filter((car) => !selected.some((item) => item.listing.id === car.id) && recommendationDiscount(car) >= LARGE_DISCOUNT_PERCENT)
    .sort((a, b) => recommendationDiscount(b) - recommendationDiscount(a) || (a.price_czk ?? Infinity) - (b.price_czk ?? Infinity) || a.id.localeCompare(b.id))[0];
  if (discount) selected.push({ listing: discount, reason: `Zlevnění ${Math.round(recommendationDiscount(discount))} %` });
  for (const listing of cheapest) {
    if (selected.length >= 3) break;
    if (!selected.some((item) => item.listing.id === listing.id)) selected.push({ listing, reason: "Jedna z nejnižších cen" });
  }
  return selected;
}