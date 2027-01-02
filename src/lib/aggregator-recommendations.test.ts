import { describe, expect, it } from "vitest";
import { chooseRecommendations, formatDayKeyCz, pragueDayKey, recommendationCategory, type RecommendationCandidate } from "./aggregator-recommendations";

type TestListing = {
  id: string;
  brand?: string | null;
  title?: string;
  year?: number | null;
  mileage_km?: number | null;
  image_url?: string | null;
  price_czk: number | null;
  first_price_czk: number | null;
  status: string;
  removed_at: string | null;
  price_warning?: { medianPrice: number; peerCount: number; percentBelow: number };
};

function candidate(
  id: string,
  overrides: Partial<TestListing> & { medianPrice?: number | null; medianKm?: number | null; peerCount?: number } = {},
): RecommendationCandidate<TestListing> {
  const { medianPrice = 300_000, medianKm = 150_000, peerCount = 12, ...listing } = overrides;
  const price = listing.price_czk !== undefined ? listing.price_czk : 260_000;
  return {
    listing: {
      id,
      brand: "Škoda",
      title: "Škoda Octavia",
      year: 2020,
      mileage_km: 140_000,
      image_url: "https://example.com/car.jpg",
      price_czk: price,
      first_price_czk: listing.first_price_czk !== undefined ? listing.first_price_czk : price,
      status: "active",
      removed_at: null,
      ...listing,
    },
    medianPrice,
    medianKm,
    peerCount,
  };
}

describe("doporučené vozy", () => {
  it("kategorii určuje jen značka a model, nikoli cena, stav nebo stránka výsledků", () => {
    const search = { brand: "Škoda", model: "Octavia", priceFrom: 500000, status: "removed", page: 8 };
    expect(recommendationCategory(search)).toEqual({ brand: "Škoda", model: "Octavia" });
  });

  it("určí český kalendářní den i kolem půlnoci a zformátuje datum", () => {
    expect(pragueDayKey(new Date("2027-01-02T22:55:00Z"))).toBe("2027-01-02");
    expect(pragueDayKey(new Date("2027-01-02T23:05:00Z"))).toBe("2027-01-03");
    expect(formatDayKeyCz("2027-01-03")).toBe("3. 1. 2027");
  });

  it("vybere tři různé role výhodného kupu místo jen nejnižších cen", () => {
    const pool = [
      candidate("under", { brand: "Škoda", title: "Škoda Octavia", price_czk: 240_000, medianPrice: 300_000, mileage_km: 150_000 }),
      candidate("disc", { brand: "Volkswagen", title: "Volkswagen Golf", price_czk: 280_000, first_price_czk: 330_000, medianPrice: 300_000, mileage_km: 140_000 }),
      candidate("val", { brand: "Toyota", title: "Toyota Corolla", price_czk: 295_000, medianPrice: 300_000, mileage_km: 90_000, medianKm: 150_000 }),
      candidate("cheap", { brand: "Ford", title: "Ford Focus", price_czk: 85_000, medianPrice: 90_000, mileage_km: 260_000, medianKm: 220_000 }),
    ];
    const result = chooseRecommendations(pool, { dayKey: "2027-01-03", diversifyBrands: true });
    expect(result.map((item) => item.listing.id)).toEqual(["under", "disc", "val"]);
    expect(result[0]?.reason).toBe("O 20 % pod běžnou cenou modelu");
    expect(result[1]?.reason).toBe("Zlevnění 15 %");
    expect(result[2]?.reason).toBe("O 40 % nižší nájezd za fér cenu");
  });

  it("vyloučí podezřele levné nabídky, vozy pod 80 000 Kč, stažené vozy a chybnou značku v názvu", () => {
    const pool = [
      candidate("suspicious-median", { price_czk: 200_000, medianPrice: 300_000 }),
      candidate("suspicious-warning", { price_czk: 250_000, medianPrice: 300_000, price_warning: { medianPrice: 360_000, peerCount: 10, percentBelow: 31 } }),
      candidate("below-floor", { price_czk: 79_999, medianPrice: 100_000 }),
      candidate("removed", { price_czk: 240_000, status: "removed", removed_at: "2027-01-02" }),
      candidate("wrong-brand", { brand: "Škoda", title: "VW GOLF VII", price_czk: 240_000, medianPrice: 300_000 }),
      candidate("ok", { brand: "Škoda", title: "Škoda Octavia", price_czk: 245_000, medianPrice: 300_000 }),
    ];
    expect(chooseRecommendations(pool, { dayKey: "2027-01-03" }).map((item) => item.listing.id)).toEqual(["ok"]);
  });

  it("obměňuje doporučené vozy podle dne a během jednoho dne drží stejný výběr", () => {
    const pool = [
      candidate("u1", { brand: "Škoda", title: "Škoda Octavia", price_czk: 230_000, medianPrice: 300_000 }),
      candidate("u2", { brand: "Audi", title: "Audi A4", price_czk: 235_000, medianPrice: 300_000 }),
      candidate("d1", { brand: "BMW", title: "BMW 3", price_czk: 280_000, first_price_czk: 340_000, medianPrice: 300_000 }),
      candidate("d2", { brand: "Hyundai", title: "Hyundai i30", price_czk: 280_000, first_price_czk: 330_000, medianPrice: 300_000 }),
      candidate("v1", { brand: "Toyota", title: "Toyota Corolla", price_czk: 295_000, medianPrice: 300_000, mileage_km: 80_000, medianKm: 150_000 }),
      candidate("v2", { brand: "Kia", title: "Kia Ceed", price_czk: 295_000, medianPrice: 300_000, mileage_km: 90_000, medianKm: 150_000 }),
    ];
    const day1a = chooseRecommendations(pool, { dayKey: "2027-01-03", diversifyBrands: true }).map((item) => item.listing.id);
    const day1b = chooseRecommendations(pool, { dayKey: "2027-01-03", diversifyBrands: true }).map((item) => item.listing.id);
    const day2 = chooseRecommendations(pool, { dayKey: "2027-01-04", diversifyBrands: true }).map((item) => item.listing.id);
    expect(day1a).toEqual(day1b);
    expect(day2).not.toEqual(day1a);
  });

  it("u všech vozů upřednostní různé značky a umí doplnit jen chybějící pozici", () => {
    const pool = [
      candidate("skoda-1", { brand: "Škoda", title: "Škoda Octavia", price_czk: 230_000, medianPrice: 300_000 }),
      candidate("skoda-2", { brand: "Škoda", title: "Škoda Superb", price_czk: 270_000, first_price_czk: 340_000, medianPrice: 300_000 }),
      candidate("vw-1", { brand: "Volkswagen", title: "Volkswagen Golf", price_czk: 275_000, first_price_czk: 330_000, medianPrice: 300_000 }),
      candidate("mazda-1", { brand: "Mazda", title: "Mazda 3", price_czk: 295_000, medianPrice: 300_000, mileage_km: 85_000, medianKm: 150_000 }),
    ];
    const full = chooseRecommendations(pool, { dayKey: "2027-01-03", diversifyBrands: true });
    expect(new Set(full.map((item) => item.listing.brand)).size).toBe(3);

    const replacement = chooseRecommendations(pool, {
      dayKey: "2027-01-03",
      diversifyBrands: true,
      excludeIds: new Set(["skoda-1", "vw-1"]),
      excludeBrands: new Set(["Škoda", "Volkswagen"]),
      limit: 1,
    });
    expect(replacement.map((item) => item.listing.id)).toEqual(["mazda-1"]);
  });
});