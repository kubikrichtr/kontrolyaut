import { createServerFn } from "@tanstack/react-start";
import { PAGE_SIZE, TYPE_YEAR_SPAN, aggregatorSearchSchema, toAggregatorStats, toTypePrices, typePricesInputSchema, type AggregatorListing, type AggregatorOverview, type AggregatorResults, type PricePoint, type TypePriceReport } from "./aggregator";
import { enrichListingPriceWarnings, loadSmartRecommendationCandidates, publicDb } from "./aggregator.server";
import { chooseRecommendations, pragueDayKey, RECOMMENDATION_COUNT } from "./aggregator-recommendations";
import { MIN_LISTING_PRICE_CZK } from "./aggregator-sauto";

const COLUMNS = "id, url, title, snippet, image_url, brand, model, year, mileage_km, fuel, transmission, power_kw, price_czk, first_price_czk, price_checked_at, locality, posted_on, first_seen_at, removed_at, last_confirmed_at, removal_detected_at, status, aggregator_sources(name)";

export const getAggregatorRecommendations = createServerFn({ method: "GET" })
  .inputValidator((input) => aggregatorSearchSchema.pick({ brand: true, model: true }).parse(input ?? {}))
  .handler(async ({ data }) => {
    const db = publicDb();
    const dayKey = pragueDayKey(new Date());
    const isAllScope = !data.brand && !data.model;
    let selected: Array<{ listing: AggregatorListing; reason: string }> = [];

    if (isAllScope) {
      const stored = await db.from("aggregator_daily_recommendations")
        .select("rank, listing_id, reason")
        .eq("day_key", dayKey)
        .eq("scope_key", "all")
        .order("rank", { ascending: true });
      const storedRows = stored.error ? [] : (stored.data ?? []);
      if (storedRows.length) {
        const storedListings = await db.from("aggregator_listings")
          .select(COLUMNS)
          .in("id", storedRows.map((row) => row.listing_id))
          .eq("status", "active")
          .is("removed_at", null)
          .gte("price_czk", MIN_LISTING_PRICE_CZK);
        if (!storedListings.error && storedListings.data?.length) {
          const mapped = storedListings.data.map(({ aggregator_sources, ...row }): AggregatorListing => ({ ...row, source_name: aggregator_sources?.name ?? "", price_history: [] }));
          const enrichedStored = await enrichListingPriceWarnings(db, mapped);
          const byId = new Map(enrichedStored.filter((car) => !car.price_warning).map((car) => [car.id, car]));
          for (const row of storedRows) {
            const listing = byId.get(row.listing_id);
            if (listing) selected.push({ listing, reason: row.reason });
          }
        }
      }
    }

    if (selected.length < RECOMMENDATION_COUNT) {
      const candidates = await loadSmartRecommendationCandidates(db, {
        ...(data.brand ? { brand: data.brand } : {}),
        ...(data.model ? { model: data.model } : {}),
      });
      const excludeIds = new Set(selected.map((item) => item.listing.id));
      const excludeBrands = new Set(selected.map((item) => item.listing.brand).filter((brand): brand is string => Boolean(brand)));
      const filled = chooseRecommendations(candidates, {
        dayKey,
        diversifyBrands: isAllScope,
        excludeIds,
        excludeBrands,
        limit: RECOMMENDATION_COUNT - selected.length,
      });
      selected = [...selected, ...filled];
    }

    const ids = selected.map((item) => item.listing.id);
    const history = ids.length
      ? await db.from("aggregator_price_history").select("listing_id, price_czk, recorded_at").in("listing_id", ids).order("recorded_at", { ascending: false }).order("id").limit(1000)
      : null;
    if (history?.error) throw new Error("Historii doporučených vozů se nepodařilo načíst.");
    return {
      dayKey,
      items: selected.map(({ listing, reason }) => ({
        reason,
        listing: {
          ...listing,
          price_history: (history?.data ?? [])
            .filter((point) => point.listing_id === listing.id)
            .map(({ price_czk, recorded_at }) => ({ price_czk, recorded_at })),
        },
      })),
    };
  });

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
    if (data.kmFrom !== undefined) query = query.gte("mileage_km", data.kmFrom);
    if (data.kmTo !== undefined) query = query.lte("mileage_km", data.kmTo);
    if (data.powerFrom !== undefined) query = query.gte("power_kw", data.powerFrom);
    if (data.powerTo !== undefined) query = query.lte("power_kw", data.powerTo);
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
    const listings = (rows.data ?? []).map(({ aggregator_sources, ...row }): AggregatorListing => ({ ...row, source_name: aggregator_sources?.name ?? "", price_history: byListing.get(row.id) ?? [] }));
    return {
      listings: await enrichListingPriceWarnings(db, listings),
      total: rows.count ?? 0,
      stats: toAggregatorStats(stats.data?.[0]),
    };
  });

export const getAggregatorTypePrices = createServerFn({ method: "GET" })
  .inputValidator((input) => typePricesInputSchema.parse(input))
  .handler(async ({ data }): Promise<TypePriceReport> => {
    const db = publicDb();
    const type = { p_brand: data.brand, p_model: data.model };
    const range = data.year === undefined ? null : { yearFrom: data.year - TYPE_YEAR_SPAN, yearTo: data.year + TYPE_YEAR_SPAN };
    const [model, years] = await Promise.all([
      db.rpc("aggregator_type_prices", type),
      range ? db.rpc("aggregator_type_prices", { ...type, p_year_from: range.yearFrom, p_year_to: range.yearTo }) : null,
    ]);
    if (model.error || years?.error) {
      console.error("aggregator type prices failed", model.error?.message, years?.error?.message);
      throw new Error("Průměrné ceny se nepodařilo načíst.");
    }
    return { model: toTypePrices(model.data?.[0]), years: range && years ? { ...toTypePrices(years.data?.[0]), ...range } : null };
  });
