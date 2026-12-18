import { createServerFn } from "@tanstack/react-start";
import { PAGE_SIZE, aggregatorSearchSchema, type AggregatorListing, type AggregatorOverview, type AggregatorResults, type PricePoint } from "./aggregator";
import { publicDb } from "./aggregator.server";

const COLUMNS = "id, url, title, snippet, image_url, brand, model, year, mileage_km, fuel, transmission, power_kw, price_czk, first_price_czk, locality, posted_on, first_seen_at, removed_at, status, aggregator_sources(name)";

export const getAggregatorOverview = createServerFn({ method: "GET" }).handler(async (): Promise<AggregatorOverview> => {
  const db = publicDb();
  const [facets, sources] = await Promise.all([
    db.rpc("aggregator_facets"),
    db.from("aggregator_sources").select("name, url, kind, last_run_at, last_status").eq("active", true).order("name"),
  ]);
  if (facets.error || sources.error) {
    console.error("aggregator overview failed", facets.error?.message, sources.error?.message);
    throw new Error("Přehled se nepodařilo načíst.");
  }
  return { facets: (facets.data ?? []).map((row) => ({ brand: row.brand, model: row.model, listings: Number(row.listings) })), sources: sources.data ?? [] };
});

export const searchAggregator = createServerFn({ method: "GET" })
  .inputValidator((input) => aggregatorSearchSchema.parse(input ?? {}))
  .handler(async ({ data }): Promise<AggregatorResults> => {
    const db = publicDb();
    let query = db.from("aggregator_listings").select(COLUMNS, { count: "exact" }).eq("status", data.status);
    if (data.brand) query = query.eq("brand", data.brand);
    if (data.model) query = query.eq("model", data.model);
    if (data.fuel) query = query.eq("fuel", data.fuel);
    if (data.transmission) query = query.eq("transmission", data.transmission);
    if (data.yearFrom !== undefined) query = query.gte("year", data.yearFrom);
    if (data.yearTo !== undefined) query = query.lte("year", data.yearTo);
    if (data.priceFrom !== undefined) query = query.gte("price_czk", data.priceFrom);
    if (data.priceTo !== undefined) query = query.lte("price_czk", data.priceTo);
    if (data.kmTo !== undefined) query = query.lte("mileage_km", data.kmTo);
    if (data.q) query = query.ilike("title", `%${data.q.replace(/[\\%_]/g, "\\$&")}%`);
    if (data.sort === "price_asc") query = query.order("price_czk", { ascending: true, nullsFirst: false });
    else if (data.sort === "price_desc") query = query.order("price_czk", { ascending: false, nullsFirst: false });
    else if (data.sort === "km_asc") query = query.order("mileage_km", { ascending: true, nullsFirst: false });
    else query = query.order("first_seen_at", { ascending: false });
    const from = (data.page - 1) * PAGE_SIZE;

    const [rows, stats] = await Promise.all([
      query.order("id").range(from, from + PAGE_SIZE - 1),
      db.rpc("aggregator_market_stats", { ...(data.brand ? { p_brand: data.brand } : {}), ...(data.model ? { p_model: data.model } : {}) }),
    ]);
    if (rows.error || stats.error) {
      console.error("aggregator search failed", rows.error?.message, stats.error?.message);
      throw new Error("Vyhledávání se nepodařilo.");
    }
    const ids = (rows.data ?? []).map((row) => row.id);
    const history = ids.length
      ? await db.from("aggregator_price_history").select("listing_id, price_czk, recorded_at").in("listing_id", ids).order("recorded_at", { ascending: false }).order("id").limit(1000)
      : null;
    if (history?.error) {
      console.error("aggregator price history failed", history.error.message);
      throw new Error("Historii cen se nepodařilo načíst.");
    }
    const byListing = new Map<string, PricePoint[]>();
    for (const { listing_id, ...point } of history?.data ?? []) byListing.set(listing_id, [...(byListing.get(listing_id) ?? []), point]);
    const summary = stats.data?.[0];
    const number = (value: number | null | undefined) => (value == null ? null : Math.round(Number(value)));
    return {
      listings: (rows.data ?? []).map(({ aggregator_sources, ...row }): AggregatorListing => ({ ...row, source_name: aggregator_sources?.name ?? "", price_history: byListing.get(row.id) ?? [] })),
      total: rows.count ?? 0,
      stats: {
        activeCount: Number(summary?.active_count ?? 0),
        medianPrice: number(summary?.median_price),
        removedCount: Number(summary?.removed_count ?? 0),
        medianDays: number(summary?.median_days),
        medianRemovedPrice: number(summary?.median_removed_price),
      },
    };
  });
