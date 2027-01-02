import { knownBrand, type AggregatorListing } from "./aggregator";
import { LOW_PRICE_MIN_PEERS, LOW_PRICE_PERCENT } from "./aggregator-price-warning";
import { MIN_LISTING_PRICE_CZK } from "./aggregator-sauto";

type CandidateListing = Pick<AggregatorListing, "id" | "price_czk" | "first_price_czk" | "status" | "removed_at">
  & Partial<Pick<AggregatorListing, "title" | "brand" | "year" | "mileage_km" | "image_url" | "price_warning">>;
export type RecommendationBucket = "under_market" | "discounted" | "value" | "fallback";
export type RecommendationCandidate<T extends CandidateListing = CandidateListing> = {
  listing: T;
  bucket?: RecommendationBucket;
  medianPrice?: number | null;
  medianKm?: number | null;
  peerCount?: number;
};
export type ChooseRecommendationsOptions = {
  dayKey?: string;
  diversifyBrands?: boolean;
  excludeIds?: ReadonlySet<string>;
  excludeBrands?: ReadonlySet<string>;
  limit?: number;
};

export const LARGE_DISCOUNT_PERCENT = 10;
export const MAX_REASONABLE_DISCOUNT_PERCENT = 45;
export const MIN_BELOW_MARKET_PERCENT = 10;
export const MAX_BELOW_MARKET_PERCENT = 28;
export const MIN_BELOW_KM_PERCENT = 15;
export const RECOMMENDATION_COUNT = 3;

export function recommendationCategory(search: { brand?: string; model?: string }) {
  return { ...(search.brand ? { brand: search.brand } : {}), ...(search.model ? { model: search.model } : {}) };
}

export function pragueDayKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function formatDayKeyCz(dayKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) return dayKey;
  return `${Number(match[3])}. ${Number(match[2])}. ${match[1]}`;
}

export function recommendationDiscount(car: CandidateListing) {
  return car.first_price_czk != null && car.first_price_czk > 0 && car.price_czk != null
    ? Math.max(0, (car.first_price_czk - car.price_czk) / car.first_price_czk * 100) : 0;
}

function belowMarketPercent(item: RecommendationCandidate): number | null {
  const price = item.listing.price_czk;
  const median = item.medianPrice;
  if (price == null || price <= 0 || median == null || median <= 0 || (item.peerCount ?? 0) < LOW_PRICE_MIN_PEERS) return null;
  return ((median - price) / median) * 100;
}

function belowKmPercent(item: RecommendationCandidate): number | null {
  const km = item.listing.mileage_km;
  const medianKm = item.medianKm;
  if (km == null || km <= 0 || medianKm == null || medianKm <= 0 || (item.peerCount ?? 0) < LOW_PRICE_MIN_PEERS) return null;
  return ((medianKm - km) / medianKm) * 100;
}

function hasFullInfo(car: CandidateListing): number {
  return car.image_url && car.mileage_km != null && car.mileage_km > 0 && car.year != null ? 1 : 0;
}

function isSuspiciouslyCheap(item: RecommendationCandidate): boolean {
  if (item.listing.price_warning) return true;
  const pct = belowMarketPercent(item);
  return pct != null && pct >= LOW_PRICE_PERCENT;
}

function isEligibleCandidate(item: RecommendationCandidate): boolean {
  const car = item.listing;
  const titleBrand = car.title ? knownBrand(car.title) : null;
  return car.status === "active"
    && !car.removed_at
    && car.price_czk != null
    && car.price_czk >= MIN_LISTING_PRICE_CZK
    && (!titleBrand || !car.brand || titleBrand === car.brand)
    && !isSuspiciouslyCheap(item);
}

function dayNumber(dayKey: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) return 0;
  return Math.max(0, Math.floor(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86_400_000));
}

function pickFromPool<T extends CandidateListing>(
  pool: RecommendationCandidate<T>[],
  offset: number,
  usedIds: Set<string>,
  usedBrands: Set<string>,
  diversifyBrands: boolean,
): RecommendationCandidate<T> | undefined {
  if (!pool.length) return undefined;
  const start = ((offset % pool.length) + pool.length) % pool.length;
  for (const requireNewBrand of diversifyBrands ? [true, false] : [false]) {
    for (let step = 0; step < pool.length; step++) {
      const candidate = pool[(start + step) % pool.length];
      if (!candidate || usedIds.has(candidate.listing.id)) continue;
      const brand = candidate.listing.brand?.trim().toLowerCase();
      if (requireNewBrand && brand && usedBrands.has(brand)) continue;
      return candidate;
    }
  }
  return undefined;
}

function formatReason(item: RecommendationCandidate, role: RecommendationBucket): string {
  if (role === "under_market") {
    const pct = belowMarketPercent(item);
    return pct != null && pct >= MIN_BELOW_MARKET_PERCENT
      ? `O ${Math.round(pct)} % pod běžnou cenou modelu`
      : "Výhodná cena oproti trhu";
  }
  if (role === "discounted") {
    return `Zlevnění ${Math.round(recommendationDiscount(item.listing))} %`;
  }
  if (role === "value") {
    const kmPct = belowKmPercent(item);
    return kmPct != null && kmPct >= MIN_BELOW_KM_PERCENT
      ? `O ${Math.round(kmPct)} % nižší nájezd za fér cenu`
      : "Příznivý nájezd za fér cenu";
  }
  return "Výhodná nabídka v kategorii";
}

/** Selects up to 3 balanced "good buy" listings rotated once per Prague day, excluding suspiciously cheap outliers. */
export function chooseRecommendations<T extends CandidateListing>(
  candidates: RecommendationCandidate<T>[],
  options: ChooseRecommendationsOptions = {},
): Array<{ listing: T; reason: string }> {
  const limit = Math.max(0, options.limit ?? RECOMMENDATION_COUNT);
  if (!limit) return [];
  const day = dayNumber(options.dayKey ?? pragueDayKey());
  const diversifyBrands = options.diversifyBrands ?? false;
  const usedIds = new Set<string>(options.excludeIds ?? []);
  const usedBrands = new Set<string>([...(options.excludeBrands ?? [])].map((brand) => brand.trim().toLowerCase()));

  const valid = candidates.filter(isEligibleCandidate);
  const dedupe = (list: RecommendationCandidate<T>[]) => [...new Map(list.map((item) => [item.listing.id, item])).values()];

  const underMarketPool = dedupe(valid.filter((item) => {
    const pct = belowMarketPercent(item);
    return pct != null && pct >= MIN_BELOW_MARKET_PERCENT && pct <= MAX_BELOW_MARKET_PERCENT;
  })).sort((a, b) =>
    hasFullInfo(b.listing) - hasFullInfo(a.listing)
    || (belowMarketPercent(b) ?? 0) - (belowMarketPercent(a) ?? 0)
    || (a.listing.mileage_km ?? Infinity) - (b.listing.mileage_km ?? Infinity)
    || a.listing.id.localeCompare(b.listing.id));

  const discountedPool = dedupe(valid.filter((item) => {
    const pct = recommendationDiscount(item.listing);
    const marketPct = belowMarketPercent(item);
    return pct >= LARGE_DISCOUNT_PERCENT
      && pct <= MAX_REASONABLE_DISCOUNT_PERCENT
      && (marketPct == null || marketPct <= MAX_BELOW_MARKET_PERCENT);
  })).sort((a, b) =>
    hasFullInfo(b.listing) - hasFullInfo(a.listing)
    || recommendationDiscount(b.listing) - recommendationDiscount(a.listing)
    || (a.listing.price_czk ?? Infinity) - (b.listing.price_czk ?? Infinity)
    || a.listing.id.localeCompare(b.listing.id));

  const valueScore = (item: RecommendationCandidate<T>) =>
    (belowKmPercent(item) ?? 0) + Math.max(0, belowMarketPercent(item) ?? 0);
  const valuePool = dedupe(valid.filter((item) => {
    const kmPct = belowKmPercent(item);
    const marketPct = belowMarketPercent(item);
    return hasFullInfo(item.listing) === 1
      && kmPct != null && kmPct >= MIN_BELOW_KM_PERCENT
      && marketPct != null && marketPct >= -5 && marketPct <= MAX_BELOW_MARKET_PERCENT;
  })).sort((a, b) =>
    valueScore(b) - valueScore(a)
    || (b.listing.year ?? 0) - (a.listing.year ?? 0)
    || a.listing.id.localeCompare(b.listing.id));

  const fallbackPool = dedupe(valid).sort((a, b) =>
    hasFullInfo(b.listing) - hasFullInfo(a.listing)
    || (a.listing.price_czk ?? Infinity) - (b.listing.price_czk ?? Infinity)
    || a.listing.id.localeCompare(b.listing.id));

  const selected: Array<{ listing: T; reason: string }> = [];
  const take = (pool: RecommendationCandidate<T>[], role: RecommendationBucket, offset: number) => {
    if (selected.length >= limit) return;
    const pick = pickFromPool(pool, offset, usedIds, usedBrands, diversifyBrands);
    if (!pick) return;
    usedIds.add(pick.listing.id);
    if (pick.listing.brand) usedBrands.add(pick.listing.brand.trim().toLowerCase());
    selected.push({ listing: pick.listing, reason: formatReason(pick, role) });
  };

  take(underMarketPool, "under_market", day);
  take(discountedPool, "discounted", day * 3 + 1);
  take(valuePool, "value", day * 5 + 2);

  for (const [pool, role, shift] of [
    [underMarketPool, "under_market", day + 1],
    [valuePool, "value", day * 5 + 3],
    [discountedPool, "discounted", day * 3 + 2],
    [fallbackPool, "fallback", day],
  ] as const) {
    while (selected.length < limit) {
      const before = selected.length;
      take(pool, role, shift + selected.length);
      if (selected.length === before) break;
    }
  }

  return selected;
}
}