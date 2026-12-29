import { afterEach, describe, expect, it, vi } from "vitest";
import { runSautoCatchup } from "./aggregator.server";
import { sautoSmartPlan } from "./aggregator-sauto";

afterEach(() => vi.unstubAllGlobals());

describe("jednorázové dotažení Sauta", () => {
  function setup(ingestError: { message: string } | null = null, saved = true) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify([{ key: "aggregator_sources", value: "https://www.sauto.cz/" }]))));
    const source = { id: "source", url: "https://www.sauto.cz/", crawl_offset: 1000015600 };
    const query = { select: vi.fn(), eq: vi.fn(), in: vi.fn(), limit: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: source, error: null }) };
    for (const key of ["select", "eq", "in", "limit"] as const) query[key].mockReturnValue(query);
    const update = { eq: vi.fn(), select: vi.fn().mockResolvedValue({ data: saved ? [{ id: source.id }] : [], error: null }) };
    update.eq.mockReturnValue(update);
    const table = { ...query, update: vi.fn().mockReturnValue(update) };
    const db = { from: vi.fn().mockReturnValue(table), rpc: vi.fn().mockResolvedValue({ data: 0, error: ingestError }) };
    const read = vi.fn().mockResolvedValue({ rows: [], cursor: sautoSmartPlan(1000017000).cursor, requests: 8, coveragePages: 7, failures: 0 });
    return { db: db as unknown as Parameters<typeof runSautoCatchup>[0], mock: db, table, update, read, source };
  }

  it("navazuje na uloženou pozici, používá osm stránek a neověřuje staré inzeráty", async () => {
    const s = setup();
    const result = await runSautoCatchup(s.db, s.read);
    expect(s.read).toHaveBeenCalledWith(s.source.crawl_offset, 8, expect.any(Number), "www.sauto.cz");
    expect(s.mock.from.mock.calls.every(([table]) => table === "aggregator_sources")).toBe(true);
    expect(s.mock.rpc).toHaveBeenNthCalledWith(1, "aggregator_ingest", { p_source_id: "source", p_rows: [] });
    expect(s.update.eq).toHaveBeenCalledWith("crawl_offset", s.source.crawl_offset);
    expect(result.next.offset).toBe(7000);
  });

  it("neposune pokračování při chybě ukládání", async () => {
    const s = setup({ message: "write failed" });
    await expect(runSautoCatchup(s.db, s.read)).rejects.toThrow("catchup ingest");
    expect(s.table.update).not.toHaveBeenCalled();
  });

  it("úspěšnou dávku zapíše do historie běhů s počty a pozicí pokračování", async () => {
    const s = setup();
    s.mock.rpc.mockResolvedValueOnce({ data: 5, error: null });
    await runSautoCatchup(s.db, s.read);
    expect(s.mock.rpc).toHaveBeenLastCalledWith("aggregator_log_run", {
      p_source_id: "source", p_touch: false, p_status: expect.stringContaining("Jednorázové dotažení"),
      p_run: expect.objectContaining({ mode: "sauto-catchup", outcome: "ok", loaded: 0, added: 5, requests: 8, failed_pages: 0, crawl_offset: 1000017000, next_position: expect.stringContaining("posun 7000"), started_at: expect.any(String) }),
    });
  });

  it("neúspěšnou dávku zapíše do historie jako chybu bez textu databázové chyby", async () => {
    const s = setup({ message: "tajný detail databáze" });
    await expect(runSautoCatchup(s.db, s.read)).rejects.toThrow("catchup ingest");
    const [name, args] = s.mock.rpc.mock.calls.at(-1) ?? [];
    expect(name).toBe("aggregator_log_run");
    expect(args.p_run).toMatchObject({ mode: "sauto-catchup", outcome: "failed", crawl_offset: s.source.crawl_offset });
    expect(args.p_status).not.toContain("tajný");
  });

  it("výpadek zápisu historie nezruší už uloženou dávku", async () => {
    const s = setup();
    s.mock.rpc.mockResolvedValueOnce({ data: 3, error: null }).mockResolvedValueOnce({ data: null, error: { message: "log failed" } });
    await expect(runSautoCatchup(s.db, s.read)).resolves.toMatchObject({ added: 3 });
  });

  it("stejný inzerát z více stránek uloží jen jednou", async () => {
    const s = setup();
    const car = { external_id: "123", url: "https://www.sauto.cz/osobni/detail/skoda/octavia/123", title: "Škoda Octavia", snippet: "", image_url: null, brand: "Škoda", model: "Octavia", year: 2022, mileage_km: 50000, fuel: "benzín", transmission: null, power_kw: null, price_czk: 400000, locality: null, postal_code: null, posted_on: null };
    s.read.mockResolvedValue({ rows: [car, car], cursor: 1000017000, requests: 8, coveragePages: 7, failures: 0 });
    const result = await runSautoCatchup(s.db, s.read);
    expect(result.loaded).toBe(1);
    expect(s.mock.rpc).toHaveBeenCalledWith("aggregator_ingest", { p_source_id: "source", p_rows: [car] });
  });

  it("při úplném výpadku nic nezapíše ani neposune", async () => {
    const s = setup();
    s.read.mockResolvedValue({ rows: [], cursor: s.source.crawl_offset, requests: 2, coveragePages: 0, failures: 2 });
    await expect(runSautoCatchup(s.db, s.read)).rejects.toThrow("could not read any listings");
    expect(s.mock.rpc).toHaveBeenCalledExactlyOnceWith("aggregator_log_run", expect.objectContaining({ p_touch: false, p_status: expect.stringContaining("Sauto neodpovědělo") }));
    expect(s.table.update).not.toHaveBeenCalled();
  });

  it("zastaví dávky při souběžném posunu jiným během", async () => {
    const s = setup(null, false);
    await expect(runSautoCatchup(s.db, s.read)).rejects.toThrow("Concurrent Sauto run");
  });
});