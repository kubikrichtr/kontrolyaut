import { describe, expect, it } from "vitest";
import { aggregatorAnalysisText, aggregatorBookingVehicle } from "./aggregator-analysis";
import type { AggregatorListing } from "./aggregator";

const listing: AggregatorListing = {
  id: "test", url: "https://auto.bazos.cz/inzerat/123/test.php", title: "Škoda Octavia",
  snippet: "Servisní knížka chybí.", image_url: null, brand: "Škoda", model: "Octavia",
  year: 2017, mileage_km: 98000, fuel: "diesel", power_kw: 110, transmission: null,
  price_czk: 179900, first_price_czk: 199900, locality: null, posted_on: null,
  first_seen_at: "2026-12-01", last_confirmed_at: "2026-12-19", removal_detected_at: null, price_checked_at: null,
  removed_at: null, status: "active", source_name: "Bazoš", price_history: [],
};

describe("předvyplnění AI kontroly ze srovnávače", () => {
  it("přenáší údaje a úryvek vozu, ne historii sledování nebo domněnky", () => {
    const text = aggregatorAnalysisText(listing);
    expect(text).toContain("Inzerát: Škoda Octavia\nCena: 179900 Kč\nRok výroby: 2017\nNájezd: 98000 km");
    expect(text).toContain("Výkon: 110 kW");
    expect(text).toContain("Převodovka: neuvedena");
    expect(text).toContain("Servisní knížka chybí.");
    expect(text).not.toContain("199900");
    expect(text).not.toContain("2026-12-19");
  });
  it("neznámé údaje nevymýšlí a omezuje text na limit stávající analýzy", () => {
    const text = aggregatorAnalysisText({ ...listing, price_czk: null, mileage_km: null, snippet: "x".repeat(13000) });
    expect(text).toContain("Cena: neuvedena");
    expect(text).toContain("Nájezd: neuveden");
    expect(text.length).toBe(12000);
  });
});

describe("objednávka kontroly ze srovnávače", () => {
  it("předá vůz, odkaz na inzerát a označí srovnávač jako zdroj poptávky", () => {
    expect(aggregatorBookingVehicle({ ...listing, locality: "Praha" })).toEqual({
      carName: "Škoda Octavia",
      city: "Praha",
      carUrl: "https://auto.bazos.cz/inzerat/123/test.php",
      summary: "Objednáno ze srovnávače: Škoda Octavia (179 900 Kč, rok 2017, 98 000 km, Praha, Bazoš)",
    });
  });
  it("předvyplní lokalitu bez vymyšleného města nebo PSČ", () => {
    expect(aggregatorBookingVehicle({ ...listing, locality: "Hradec Králové" }).city).toBe("Hradec Králové");
    expect(aggregatorBookingVehicle(listing).city).toBe("");
  });
  it("adresu úvodní stránky zdroje jako odkaz na inzerát nepředvyplní", () => {
    expect(aggregatorBookingVehicle({ ...listing, url: "https://www.tipcars.com/" }).carUrl).toBe("");
  });
});
