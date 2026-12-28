import { describe, expect, it } from "vitest";
import { chooseRecommendations, recommendationCategory } from "./aggregator-recommendations";
const car = (id: string, price: number | null, first = price) => ({ id, price_czk: price, first_price_czk: first, status: "active", removed_at: null as string | null });
describe("doporučené vozy", () => {
  it("kategorii určuje jen značka a model, nikoli cena, stav nebo stránka výsledků", () => {
    const search = { brand: "Škoda", model: "Octavia", priceFrom: 500000, status: "removed", page: 8 };
    expect(recommendationCategory(search)).toEqual({ brand: "Škoda", model: "Octavia" });
  });
  it("vybere dva nejlevnější a třetí s největším procentním zlevněním alespoň 10 %", () => {
    const result = chooseRecommendations([car("a", 100), car("b", 200), car("c", 300), car("d", 900, 1000), car("e", 800, 1000)]);
    expect(result.map((item) => item.listing.id)).toEqual(["a", "b", "e"]);
    expect(result[2]?.reason).toBe("Zlevnění 20 %");
  });
  it("bez výrazné slevy doplní třetí nejlevnější vůz, nezdvojí inzerát", () => {
    expect(chooseRecommendations([car("a", 100), car("a", 100), car("b", 200), car("c", 300), car("d", 950, 1000)]).map((item) => item.listing.id)).toEqual(["a", "b", "c"]);
  });
  it("nevybírá stažené vozy ani nulové či chybějící ceny a nevymýšlí nabídky", () => {
    expect(chooseRecommendations([car("a", null), car("b", 0), { ...car("c", 10), status: "removed", removed_at: "2026-12-28" }, car("d", 20)]).map((item) => item.listing.id)).toEqual(["d"]);
  });
  it("při shodné ceně zachová stálé pořadí a uzná přesně desetiprocentní slevu", () => {
    expect(chooseRecommendations([car("b", 100), car("a", 100), car("c", 300), car("d", 900, 1000)]).map((item) => item.listing.id)).toEqual(["a", "b", "d"]);
  });
  it("vyřadí zjevně nesprávně přiřazenou značku v názvu", () => {
    expect(chooseRecommendations([{ ...car("a", 100), title: "VW GOLF VII", brand: "Škoda" }, { ...car("b", 200), title: "Škoda Octavia", brand: "Škoda" }]).map((item) => item.listing.id)).toEqual(["b"]);
  });
});