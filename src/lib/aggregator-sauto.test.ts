import { describe, expect, it, vi } from "vitest";
import { crawlSautoPages, nextSautoSmartCursor, SAUTO_SEGMENTS, sautoSmartPlan } from "./aggregator-sauto";

describe("Sauto – chytré dělení", () => {
  it("všechna pásma začínají nejméně na 80 000 Kč a starý kurzor restartuje bezpečně", () => {
    expect(SAUTO_SEGMENTS.every((band) => band.from !== null && band.from >= 80_000)).toBe(true);
    expect(sautoSmartPlan(100_015_600)).toMatchObject({ offset: 0, band: { from: 80_000 } });
  });
  it("začíná hlavní značkou a kombinací ceny, starý kurzor bezpečně převede", () => {
    for (const old of [0, 10_000, 201_600]) {
      expect(sautoSmartPlan(old)).toMatchObject({ offset: 0, band: { brand: "skoda", from: 80_000, to: 299_999 } });
    }
    expect(sautoSmartPlan(nextSautoSmartCursor(0, 7_982))).toMatchObject({ offset: 200, band: { brand: "skoda", to: 299_999 } });
    expect(SAUTO_SEGMENTS.slice(0, 4).every((p) => p.brand === "skoda")).toBe(true);
    expect(SAUTO_SEGMENTS.slice(-23).every((p) => p.brand === null)).toBe(true);
  });

  it("husté pásmo rozděluje bez mezery a po obou polovinách pokračuje dalším pásmem", () => {
    const left = nextSautoSmartCursor(0, 10_800);
    expect(sautoSmartPlan(left)).toMatchObject({ offset: 0, band: { brand: "skoda", from: 80_000, to: 189_999 } });
    const right = nextSautoSmartCursor(left, 100);
    expect(sautoSmartPlan(right)).toMatchObject({ offset: 0, band: { brand: "skoda", from: 190_000, to: 299_999 } });
    expect(sautoSmartPlan(nextSautoSmartCursor(right, 100))).toMatchObject({ offset: 0, band: { brand: "skoda", from: 300_000, to: 599_999 } });
  });

  it("vnořené dělení i otevřený cenový strop zachovají pořadí a pokrytí", () => {
    const left = nextSautoSmartCursor(0, 20_000);
    const innerLeft = nextSautoSmartCursor(left, 10_000);
    const innerRight = nextSautoSmartCursor(innerLeft, 0);
    expect(sautoSmartPlan(innerRight).band).toMatchObject({ from: 135_000, to: 189_999 });
    expect(sautoSmartPlan(nextSautoSmartCursor(innerRight, 0)).band).toMatchObject({ from: 190_000, to: 299_999 });
    let cursor = sautoSmartPlan(0).cursor;
    for (let i = 0; i < 3; i++) cursor = nextSautoSmartCursor(cursor, 0);
    const openLeft = nextSautoSmartCursor(cursor, 10_000);
    expect(sautoSmartPlan(openLeft).band).toMatchObject({ from: 1_000_000, to: 1_999_999 });
    expect(sautoSmartPlan(nextSautoSmartCursor(openLeft, 0)).band).toMatchObject({ from: 2_000_000, to: null });
  });

  it("po kompletním průchodu zahrne ostatní značky a začne nový cyklus", () => {
    let cursor = sautoSmartPlan(0).cursor;
    const visited = [];
    for (let i = 0; i < SAUTO_SEGMENTS.length; i++) {
      visited.push(sautoSmartPlan(cursor).band);
      cursor = nextSautoSmartCursor(cursor, 0);
    }
    expect(visited).toEqual(SAUTO_SEGMENTS);
    expect(cursor).toBe(sautoSmartPlan(0).cursor);
    expect(cursor).toBeLessThan(2_147_483_647);
  });

  it("nepřeskakuje výpadek a pokračuje od uložené pozice", () => {
    const cursor = nextSautoSmartCursor(0, 1_000);
    expect(nextSautoSmartCursor(cursor, null)).toBe(cursor);
    expect(sautoSmartPlan(cursor).offset).toBe(200);
  });

  it("při bezpečnostním prahu dělí včas a nikdy nevytvoří zakázaný posun", () => {
    expect(sautoSmartPlan(nextSautoSmartCursor(0, 9_499)).offset).toBe(200);
    expect(sautoSmartPlan(nextSautoSmartCursor(0, 9_500)).offset).toBe(0);
    let cursor = sautoSmartPlan(0).cursor;
    for (let i = 0; i < 48; i++) cursor = nextSautoSmartCursor(cursor, 9_499);
    expect(sautoSmartPlan(cursor)).toMatchObject({ offset: 0, band: { from: 300_000, to: 599_999 } });
  });

  it("při různých rozpočtech obnovuje jen jednu čerstvou stránku", async () => {
    for (const budget of [3, 6, 8]) {
      const read = vi.fn().mockResolvedValue({ total: 8_000, rows: ["car"] });
      const result = await crawlSautoPages(0, budget, read);
      expect(result.requests).toBe(budget);
      expect(result.coveragePages).toBe(budget - 1);
      expect(sautoSmartPlan(result.cursor).offset).toBe((budget - 1) * 200);
      expect(read.mock.calls.filter((call) => call[1] === undefined)).toHaveLength(1);
    }
  });

  it("po krátkém nebo prázdném pásmu využije zbytek dávky v dalším", async () => {
    const read = vi.fn().mockResolvedValue({ total: 50, rows: ["car"] });
    const result = await crawlSautoPages(0, 8, read);
    expect(read).toHaveBeenCalledTimes(8);
    expect(read.mock.calls[0]).toEqual([0]);
    expect(read.mock.calls[1]?.[1]).toMatchObject({ brand: "skoda", to: 299_999 });
    expect(read.mock.calls[2]?.[1]).toMatchObject({ brand: "skoda", from: 300_000 });
    expect(result).toMatchObject({ requests: 8, coveragePages: 7, failures: 0 });
    expect(result.rows).toHaveLength(8);
  });

  it("běh s neúspěšnou stránkou vrací poslední bezpečnou pozici", async () => {
    const read = vi.fn().mockResolvedValueOnce({ total: 100_000, rows: ["fresh"] })
      .mockResolvedValueOnce({ total: 2_000, rows: ["old"] }).mockResolvedValueOnce(null);
    const result = await crawlSautoPages(0, 6, read);
    expect(result).toMatchObject({ requests: 3, coveragePages: 1, failures: 1, rows: ["fresh", "old"] });
    expect(sautoSmartPlan(result.cursor).offset).toBe(200);
  });

  it("nerozpoznaná neprázdná stránka neposune kurzor", async () => {
    const read = vi.fn().mockResolvedValueOnce({ total: 100_000, rows: ["fresh"] })
      .mockResolvedValueOnce({ total: 2_000, rows: [] });
    const result = await crawlSautoPages(0, 6, read);
    expect(result.failures).toBe(1);
    expect(result.cursor).toBe(sautoSmartPlan(0).cursor);
  });
});