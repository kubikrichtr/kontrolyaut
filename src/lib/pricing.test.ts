import { describe, expect, it } from "vitest";
import { BASE_PRICE } from "./geo.functions";
import { GEO_DEFAULTS } from "./settings.server";

describe("základní cena kontroly vozu", () => {
  it("je 3 790 Kč v objednávce i výchozím nastavení ceníku", () => {
    expect(BASE_PRICE).toBe(3790);
    expect(GEO_DEFAULTS.basePrice).toBe(3790);
  });
});
