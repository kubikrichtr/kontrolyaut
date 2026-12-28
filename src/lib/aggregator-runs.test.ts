import { describe, expect, it } from "vitest";
import { aggregatorRunsQuery } from "./aggregator-runs";

describe("filtr historie běhů stahování", () => {
  it("vrací 50 posledních běhů a nejvýše 200 na jeden dotaz", () => {
    expect(aggregatorRunsQuery.parse({})).toEqual({ limit: 50 });
    expect(aggregatorRunsQuery.parse({ limit: "200" }).limit).toBe(200);
    for (const limit of ["0", "201", "abc", "1.5"]) expect(aggregatorRunsQuery.parse({ limit }).limit).toBe(50);
  });
  it("přijme jen známý zdroj a výsledek, jinak filtr vynechá", () => {
    expect(aggregatorRunsQuery.parse({ source: "sauto", outcome: "failed" })).toEqual({ limit: 50, source: "sauto", outcome: "failed" });
    expect(aggregatorRunsQuery.parse({ source: "x'; drop", outcome: "nic" })).toEqual({ limit: 50 });
  });
});
