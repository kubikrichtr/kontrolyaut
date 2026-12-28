import { describe, expect, it } from "vitest";
import { canCompare, toggleComparison } from "./aggregator-comparison";

describe("porovnání aut", () => {
  const cars = ["a", "b", "c", "d"].map((id) => ({ id, title: "Stejný model" }));
  it("povolí nejvýše tři různé inzeráty", () => {
    const selected = cars.reduce((result, car) => toggleComparison(result, car), [] as typeof cars);
    expect(selected.map((car) => car.id)).toEqual(["a", "b", "c"]);
  });
  it("opětovný výběr odebere vůz a uvolní místo", () => {
    expect(toggleComparison(toggleComparison(cars.slice(0, 3), cars[1]!), cars[3]!).map((car) => car.id)).toEqual(["a", "c", "d"]);
  });
  it("porovnání umožní pouze pro dva až tři vozy", () => {
    expect([0, 1, 2, 3, 4].map((count) => canCompare(cars.slice(0, count)))).toEqual([false, false, true, true, false]);
  });
});