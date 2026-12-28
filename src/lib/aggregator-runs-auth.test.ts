import { describe, expect, it } from "vitest";
import { isAggregatorRunsAuthorized } from "./aggregator-runs-auth.server";

const request = (authorization?: string) => new Request("https://kontrolyaut.cz/api/public/aggregator-runs", {
  headers: authorization ? { authorization } : undefined,
});

describe("zabezpečení historie stahování", () => {
  it("přijme pouze správné sdílené heslo v Authorization hlavičce", () => {
    expect(isAggregatorRunsAuthorized(request("Bearer spravne-heslo"), "spravne-heslo")).toBe(true);
    expect(isAggregatorRunsAuthorized(request("Bearer spatne-heslo"), "spravne-heslo")).toBe(false);
    expect(isAggregatorRunsAuthorized(request(), "spravne-heslo")).toBe(false);
  });

  it("nepustí volajícího, když heslo není nastavené", () => {
    expect(isAggregatorRunsAuthorized(request("Bearer spravne-heslo"), undefined)).toBe(false);
  });
});
