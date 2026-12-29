import { afterEach, describe, expect, it, vi } from "vitest";
import { runAggregator, runSautoRecheck } from "./aggregator.server";

afterEach(() => vi.unstubAllGlobals());

function setup() {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify([
    { key: "aggregator_sources", value: "https://www.sauto.cz/" },
    { key: "aggregator_sauto_pages_per_run", value: "8" },
  ]))));
  const source = { id: "sauto-source", url: "https://www.sauto.cz/", kind: "sauto", active: true, last_run_at: null, crawl_offset: 1000015600 };
  const sources = {
    select: vi.fn(), eq: vi.fn(), in: vi.fn(), limit: vi.fn(),
    order: vi.fn().mockResolvedValue({ data: [source], error: null }),
    maybeSingle: vi.fn().mockResolvedValue({ data: source, error: null }),
    upsert: vi.fn().mockResolvedValue({ error: null }),
    update: vi.fn(),
  };
  for (const method of ["select", "eq", "in", "limit"] as const) sources[method].mockReturnValue(sources);
  sources.update.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
  const car = { id: "car", url: "https://www.sauto.cz/osobni/detail/skoda/octavia/123", price_czk: 200000, unchanged_checks: 0, brand: "Škoda", model: "Octavia" };
  const listings = { select: vi.fn(), eq: vi.fn(), lte: vi.fn(), order: vi.fn(), limit: vi.fn().mockResolvedValue({ data: [car], error: null }) };
  for (const method of ["select", "eq", "lte", "order"] as const) listings[method].mockReturnValue(listings);
  const mock = { from: vi.fn((table: string) => table === "aggregator_sources" ? sources : listings), rpc: vi.fn().mockResolvedValue({ data: 0, error: null }) };
  const db = mock as unknown as Parameters<typeof runAggregator>[0];
  const read = vi.fn().mockResolvedValue({ rows: [], cursor: 1000017000, requests: 8, coveragePages: 7, failures: 0 });
  const check = vi.fn().mockResolvedValue({ published: true, price: 180000 });
  return { db, mock, source, sources, listings, read, check, car };
}

describe("oddělené načítání a ověřování Sauta", () => {
  for (const lane of ["sauto", "scheduled"] as const) {
    it(`${lane}: používá nastavených osm stránek a nečte frontu starých nabídek`, async () => {
      const s = setup();
      await runAggregator(s.db, lane, s.read);
      expect(s.read).toHaveBeenCalledWith(s.source.crawl_offset, 8, expect.any(Number), "www.sauto.cz");
      expect(s.mock.from.mock.calls.every(([table]) => table === "aggregator_sources")).toBe(true);
      expect(s.mock.rpc).not.toHaveBeenCalledWith("aggregator_record_checks", expect.anything());
      expect(s.mock.rpc).toHaveBeenLastCalledWith("aggregator_log_run", expect.objectContaining({
        p_touch: true, p_run: expect.objectContaining({ mode: "sauto", checked: 0, loaded: 0, requests: 8 }),
      }));
      expect(s.sources.update).toHaveBeenCalledWith({ crawl_offset: 1000017000 });
    });
  }

  it("ověří cenu nejvýše 30 starších nabídek bez načítání stránek a změny pozice či času načítání", async () => {
    const s = setup();
    await expect(runSautoRecheck(s.db, s.check)).resolves.toMatchObject({ checked: 1, requests: 1 });
    expect(s.listings.limit).toHaveBeenCalledWith(30);
    expect(s.listings.eq).toHaveBeenCalledWith("source_id", "sauto-source");
    expect(s.listings.eq).toHaveBeenCalledWith("status", "active");
    expect(s.listings.lte).toHaveBeenCalledWith("next_check_at", expect.any(String));
    expect(s.check).toHaveBeenCalledExactlyOnceWith(s.car.url, "www.sauto.cz");
    expect(s.sources.update).not.toHaveBeenCalled();
    expect(s.sources.upsert).not.toHaveBeenCalled();
    expect(s.mock.rpc).toHaveBeenCalledWith("aggregator_record_checks", {
      p_alive: [expect.objectContaining({ id: "car", price_czk: 180000, unchanged_checks: 0 })], p_gone: [], p_unknown: [],
    });
    expect(s.mock.rpc).toHaveBeenLastCalledWith("aggregator_log_run", expect.objectContaining({
      p_touch: false, p_run: expect.objectContaining({ mode: "sauto-recheck", loaded: 0, added: 0, checked: 1 }),
    }));
    expect(s.mock.rpc).not.toHaveBeenCalledWith("aggregator_ingest", expect.anything());
    expect(s.read).not.toHaveBeenCalled();
  });

  it("nejasná odpověď není zmizení ani změna ceny", async () => {
    const s = setup();
    s.check.mockResolvedValue({ published: null, price: null });
    await expect(runSautoRecheck(s.db, s.check)).resolves.toMatchObject({ checked: 0, unclear: 1, removed: 0 });
    expect(s.mock.rpc).toHaveBeenCalledWith("aggregator_record_checks", { p_alive: [], p_gone: [], p_unknown: ["car"] });
  });

  it("prázdná fronta se zapíše jako nečinný běh bez zápisu kontrol", async () => {
    const s = setup();
    s.listings.limit.mockResolvedValue({ data: [], error: null });
    await runSautoRecheck(s.db, s.check);
    expect(s.check).not.toHaveBeenCalled();
    expect(s.mock.rpc).toHaveBeenCalledExactlyOnceWith("aggregator_log_run", expect.objectContaining({
      p_touch: false, p_run: expect.objectContaining({ mode: "sauto-recheck", outcome: "idle", checked: 0 }),
    }));
  });

  it("při chybě zápisu ponechá pozici a zaznamená pevný text chyby", async () => {
    const s = setup();
    s.mock.rpc.mockResolvedValueOnce({ data: 0, error: { message: "soukromý detail" } });
    await expect(runSautoRecheck(s.db, s.check)).rejects.toThrow("recheck write");
    expect(s.sources.update).not.toHaveBeenCalled();
    expect(s.mock.rpc).toHaveBeenLastCalledWith("aggregator_log_run", expect.objectContaining({
      p_touch: false, p_status: "Ověřování Sauto se nezdařilo, zkusíme to při dalším běhu",
      p_run: expect.objectContaining({ mode: "sauto-recheck", outcome: "failed" }),
    }));
  });
});