import { describe, expect, it } from "vitest";
import { activeFilters, clearFilters, removeFilter } from "./aggregator-filters";

describe("ovládání filtrů Srovnávače", () => {
  it("zruší jen vybranou podmínku a vrátí výsledky na první stránku", () => {
    expect(removeFilter({ brand: "Škoda", model: "Octavia", priceTo: 200000, page: 3, sort: "price_asc" }, "priceTo")).toEqual({ brand: "Škoda", model: "Octavia", sort: "price_asc" });
  });
  it("při zrušení značky zruší i její model, ostatní podmínky ponechá", () => {
    expect(removeFilter({ brand: "Škoda", model: "Octavia", fuel: "diesel" }, "brand")).toEqual({ fuel: "diesel" });
  });
  it("vymaže všechny podmínky i stránku a zachová samostatné řazení", () => {
    expect(clearFilters({ q: "Combi", brand: "Škoda", status: "removed", page: 2, sort: "km_asc" })).toEqual({ sort: "km_asc" });
    expect(clearFilters({ priceTo: 100000 })).toEqual({});
  });
  it("štítky obsahují všechny zadané podmínky, nikoli řazení, stránku a výchozí stav", () => {
    expect(activeFilters({ yearFrom: 2018, priceTo: 0, fuel: "diesel", status: "active", sort: "newest", page: 2 }).map(({ key }) => key)).toEqual(["priceTo", "yearFrom", "fuel"]);
    expect(activeFilters({ status: "removed" })).toEqual([{ key: "status", label: "Stav inzerátu: Stažené" }]);
  });
});
