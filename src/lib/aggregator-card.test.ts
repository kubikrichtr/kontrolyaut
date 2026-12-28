import { describe, expect, it } from "vitest";
import { listingCardHighlights } from "./aggregator-card";

const now = new Date("2026-12-28T20:00:00Z");
const car = { first_price_czk: 250000, price_czk: 220000, posted_on: "2026-11-28T20:00:00Z", first_seen_at: "2026-12-27T20:00:00Z", removed_at: null };
describe("štítky karet", () => {
  it("ukáže zlevnění oproti první načtené ceně, nikoli zdražení nebo chybějící cenu", () => {
    expect(listingCardHighlights(car, now).discount).toBe(30000);
    expect(listingCardHighlights({ ...car, price_czk: 260000 }, now).discount).toBe(0);
    expect(listingCardHighlights({ ...car, price_czk: null }, now).discount).toBe(0);
  });
  it("označí nové načtení pouze po dobu prvních 48 hodin", () => {
    expect(listingCardHighlights(car, now).newlyAdded).toBe(true);
    expect(listingCardHighlights({ ...car, first_seen_at: "2026-12-26T20:00:00Z" }, now).newlyAdded).toBe(false);
    expect(listingCardHighlights({ ...car, first_seen_at: "2026-12-29T20:00:00Z" }, now).newlyAdded).toBe(false);
  });
  it("označí dlouhou nabídku od 30 dní podle data zveřejnění, ne nového importu", () => {
    expect(listingCardHighlights(car, now).longOnMarket).toBe(true);
    expect(listingCardHighlights({ ...car, posted_on: "2026-11-29T20:00:00Z" }, now).longOnMarket).toBe(false);
    expect(listingCardHighlights({ ...car, removed_at: "2026-12-28T19:00:00Z" }, now)).toMatchObject({ longOnMarket: false, newlyAdded: false });
  });
});