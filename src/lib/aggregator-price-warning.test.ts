import { describe, expect, it } from "vitest";
import { listingPriceWarning } from "./aggregator-price-warning";

const car = { brand: "Škoda", model: "Octavia", year: 2015, price_czk: 140000, status: "active", removed_at: null };
const benchmark = { medianPrice: 200000, peerCount: 5 };
describe("upozornění na podezřele nízkou cenu", () => {
  it("označí cenu od 30 % pod mediánem, ale ne těsně nad hranicí", () => {
    expect(listingPriceWarning(car, benchmark)).toEqual({ ...benchmark, percentBelow: 30 });
    expect(listingPriceWarning({ ...car, price_czk: 140001 }, benchmark)).toBeUndefined();
    expect(listingPriceWarning({ ...car, price_czk: 100000 }, benchmark)?.percentBelow).toBe(50);
  });
  it("vyžaduje nejméně pět dalších nabídek", () => {
    expect(listingPriceWarning(car, { ...benchmark, peerCount: 4 })).toBeUndefined();
    expect(listingPriceWarning(car, undefined)).toBeUndefined();
  });
  it("bez ceny nebo údajů o modelu a ročníku nic netvrdí", () => {
    expect(listingPriceWarning({ ...car, price_czk: null }, benchmark)).toBeUndefined();
    expect(listingPriceWarning({ ...car, brand: null }, benchmark)).toBeUndefined();
    expect(listingPriceWarning({ ...car, model: null }, benchmark)).toBeUndefined();
    expect(listingPriceWarning({ ...car, year: null }, benchmark)).toBeUndefined();
  });
  it("neoznačuje stažené inzeráty", () => {
    expect(listingPriceWarning({ ...car, status: "removed" }, benchmark)).toBeUndefined();
    expect(listingPriceWarning({ ...car, removed_at: "2026-12-29T12:00:00Z" }, benchmark)).toBeUndefined();
  });
  it("velká sleva proti vlastní historii nestačí bez nízké tržní ceny", () => {
    expect(listingPriceWarning({ ...car, price_czk: 200000 }, benchmark)).toBeUndefined();
  });
  it("odmítá neplatný cenový základ", () => {
    expect(listingPriceWarning(car, { ...benchmark, medianPrice: 0 })).toBeUndefined();
    expect(listingPriceWarning(car, { ...benchmark, medianPrice: NaN })).toBeUndefined();
    expect(listingPriceWarning(car, { ...benchmark, peerCount: NaN })).toBeUndefined();
  });
});