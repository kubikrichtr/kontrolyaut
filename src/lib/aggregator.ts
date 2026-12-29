import { z } from "zod";

export const FUELS = ["benzín", "diesel", "hybrid", "elektro", "plyn"] as const;
export const TRANSMISSIONS = ["manuál", "automat"] as const;
export const PAGE_SIZE = 24;

// Common models per brand; the first model named in a title wins, with longer compound names winning ties.
const MODELS: Record<string, string[]> = {
  "Alfa Romeo": ["Giulietta", "Giulia", "Stelvio", "Tonale", "MiTo", "159", "147", "156"],
  Audi: ["A1", "A3", "A4", "A5", "A6", "A7", "A8", "Q2", "Q3", "Q5", "Q7", "Q8", "TT", "e-tron"],
  BMW: ["X1", "X2", "X3", "X4", "X5", "X6", "X7", "i3", "i4", "iX", "Z4", "M3", "M5"],
  Citroën: ["Jumper", "Berlingo", "C1", "C3", "C4", "C5", "C8", "Jumpy", "Xsara", "DS3", "DS4", "DS5"],
  Cupra: ["Formentor", "Born", "Leon", "Ateca"],
  DS: ["DS7"],
  Jeep: ["Compass"],
  Lexus: ["UX"],
  Vauxhall: ["Insignia"],
  Dacia: ["Duster", "Sandero", "Logan", "Dokker", "Lodgy", "Jogger", "Spring"],
  Fiat: ["500", "Panda", "Punto", "Tipo", "Doblo", "Bravo", "Ducato", "Stilo"],
  Ford: ["Transit Connect", "Fiesta", "Focus", "Mondeo", "Kuga", "S-Max", "Galaxy", "C-Max", "Puma", "EcoSport", "Mustang", "Ranger", "Transit", "Fusion", "Edge"],
  Honda: ["Civic", "CR-V", "HR-V", "Jazz", "Accord"],
  Hyundai: ["i10", "i20", "i30", "i40", "ix20", "ix35", "Tucson", "Kona", "Santa Fe", "Ioniq", "Bayon"],
  Chevrolet: ["Aveo", "Cruze", "Captiva", "Spark", "Orlando", "Lacetti", "Camaro"],
  Kia: ["ProCeed", "Ceed", "Sportage", "Rio", "Picanto", "Sorento", "Stonic", "Niro", "Venga", "Carens", "XCeed", "EV6"],
  Mazda: ["CX-3", "CX-30", "CX-5", "CX-60", "CX-7", "MX-5", "2", "3", "5", "6"],
  "Mercedes-Benz": ["GLA", "GLB", "GLC", "GLE", "GLK", "GLS", "CLA", "CLS", "Vito", "Sprinter", "Viano", "Třída A", "Třída B", "Třída C", "Třída E", "Třída S", "ML"],
  Mitsubishi: ["Outlander", "ASX", "Lancer", "Colt", "Pajero", "L200", "Space Star", "Eclipse Cross"],
  Nissan: ["Townstar", "Qashqai", "Juke", "X-Trail", "Micra", "Leaf", "Navara", "Note"],
  Opel: ["Movano", "Astra", "Corsa", "Insignia", "Zafira", "Meriva", "Mokka", "Vectra", "Crossland", "Grandland", "Vivaro"],
  Peugeot: ["Boxer", "2008", "3008", "5008", "206", "207", "208", "307", "308", "407", "508", "Partner", "Expert", "Rifter"],
  Renault: ["Express", "Clio", "Megane", "Scenic", "Captur", "Kadjar", "Laguna", "Talisman", "Koleos", "Twingo", "Kangoo", "Trafic", "Master", "Thalia", "Fluence", "Zoe", "Arkana"],
  Seat: ["Leon", "Ibiza", "Ateca", "Arona", "Tarraco", "Alhambra", "Altea", "Toledo", "Mii"],
  Suzuki: ["Vitara", "Swift", "SX4", "S-Cross", "Jimny", "Ignis", "Baleno"],
  Škoda: ["Octavia", "Fabia", "Superb", "Kodiaq", "Karoq", "Kamiq", "Scala", "Rapid", "Yeti", "Roomster", "Citigo", "Enyaq", "Felicia", "Favorit"],
  Toyota: ["Yaris", "Corolla", "Auris", "Avensis", "RAV4", "C-HR", "Aygo", "Hilux", "Land Cruiser", "Prius", "Proace", "Verso", "Camry"],
  Volkswagen: ["ID. Buzz", "Taigo", "Golf", "Passat", "Tiguan", "Touran", "Polo", "Touareg", "Caddy", "Sharan", "Arteon", "T-Roc", "T-Cross", "Up", "Jetta", "Transporter", "Multivan", "Caravelle", "Amarok", "ID.3", "ID.4", "Scirocco", "Beetle"],
  Volvo: ["XC40", "XC60", "XC70", "XC90", "V40", "V50", "V60", "V70", "V90", "S40", "S60", "S80", "S90", "C30"],
};

export type VehicleFacts = {
  model: string | null;
  year: number | null;
  mileage_km: number | null;
  fuel: (typeof FUELS)[number] | null;
  transmission: (typeof TRANSMISSIONS)[number] | null;
  power_kw: number | null;
};

const fold = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function findModel(brand: string | null, title: string): string | null {
  const models = brand ? MODELS[brand] : undefined;
  if (!models) return null;
  const text = fold(title).replace(/\btrans(?:it|\.)\s*connect\b/g, "transit connect").replace(/\bid[. ]+buzz\b/g, "id. buzz");
  if (brand === "Mercedes-Benz") {
    const klass = /(?:^|[^a-z0-9])([abces])[ -]?(?:klasse|class|trida|\d{3})/.exec(text);
    if (klass?.[1]) return `Třída ${klass[1].toUpperCase()}`;
  }
  if (brand === "BMW") {
    const series = /(?:rada|serie|series)\s*([1-8])\b/.exec(text) ?? /(?:^|[^a-z0-9])([1-8])[0-9]{2}\s?[dei]\b/.exec(text);
    if (series?.[1]) return `Řada ${series[1]}`;
  }
  let best: { model: string; position: number } | null = null;
  for (const model of models) {
    const match = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(fold(model))}(?:[^a-z0-9]|$)`).exec(text);
    if (!match) continue;
    const position = match.index;
    if (!best || position < best.position || (position === best.position && model.length > best.model.length)) best = { model, position };
  }
  return best?.model ?? null;
}

const BRAND_ALIASES: Record<string, string> = { mercedes: "Mercedes-Benz", vw: "Volkswagen" };

/** The brand a listing title opens with, in the spelling the search uses; unknown makes return null. */
export function knownBrand(title: string): string | null {
  const text = fold(title).trim();
  const starts = (name: string) => text === name || text.startsWith(`${name} `);
  const brand = Object.keys(MODELS).sort((a, b) => b.length - a.length).find((name) => starts(fold(name)));
  if (brand) return brand;
  const alias = Object.keys(BRAND_ALIASES).find(starts);
  return alias ? (BRAND_ALIASES[alias] ?? null) : null;
}

export type VehicleIdentity = { brand: string | null; model: string | null };

/** False only when both sides name a brand or a model and they differ; an unknown side never counts as another car. Mirrors aggregator_same_vehicle in the database. */
export function isSameVehicle(stored: VehicleIdentity, current: VehicleIdentity): boolean {
  const differs = (a: string | null, b: string | null) => Boolean(a && b && fold(a) !== fold(b));
  return !differs(stored.brand, current.brand) && !differs(stored.model, current.model);
}

/** Reads basic vehicle parameters from free listing text; unknown values stay null rather than guessed. */
export function extractVehicleFacts(brand: string | null, title: string, snippet: string, currentYear: number): VehicleFacts {
  const text = `${title}\n${snippet}`;
  const lower = fold(text);

  // Years tied to inspections or validity are not the production year.
  const withoutValidity = lower.replace(/(?:stk|tk|ek|platn\w*|do|dalnicni\w*|znamk\w*)\D{0,14}(?:19|20)\d{2}/g, " ");
  const years = [...withoutValidity.matchAll(/(?<![\d.,])(19[89]\d|20[0-3]\d)(?![\d]|\s*(?:km|kc|ccm|kw))/g)]
    .map((match) => Number(match[1]))
    .filter((year) => year <= currentYear);
  const labelled = /(?:r\.?\s?v\.?|rok(?:\s+vyroby)?|vyroba|model)\D{0,6}((?:19[89]|20[0-3])\d)/.exec(withoutValidity);
  const labelledYear = labelled?.[1] ? Number(labelled[1]) : null;
  const year = labelledYear && labelledYear <= currentYear ? labelledYear : (years[0] ?? null);

  let mileage: number | null = null;
  const thousands = /(\d{2,3})(?:[.,]\d)?\s*(?:tis\.?|tkm|t\.\s?km)(?!\w)/.exec(lower);
  const plain = /(\d{1,3}(?:[ .\u00a0]\d{3})+|\d{4,6})\s*km(?![a-z/])/.exec(lower);
  if (plain?.[1]) mileage = Number(plain[1].replace(/\D/g, ""));
  else if (thousands?.[1]) mileage = Number(thousands[1]) * 1000;
  if (mileage !== null && (mileage < 500 || mileage > 999_999)) mileage = null;

  const power = /(\d{2,3})\s*kw/.exec(lower);
  const powerKw = power?.[1] ? Number(power[1]) : null;

  let fuel: VehicleFacts["fuel"] = null;
  if (/elektromobil|elektro\b|electric|\bev\b|e-tron|\bid\.[3-7]/.test(lower)) fuel = "elektro";
  else if (/hybrid|phev/.test(lower)) fuel = "hybrid";
  else if (/\blpg\b|\bcng\b/.test(lower)) fuel = "plyn";
  else if (/(?<![a-z])(?:tdi|hdi|cdi|dci|jtd\w?|cdti|sdi)\b|crdi|tdci|d-?4d|diesel|nafta|naftov/.test(lower)) fuel = "diesel";
  else if (/benzin|(?<![a-z])(?:tsi|tfsi|mpi|fsi|vti|tce|gdi)\b|ecoboost/.test(lower)) fuel = "benzín";

  let transmission: VehicleFacts["transmission"] = null;
  if (/automat|\bdsg\b|tiptronic|s-?tronic|\bcvt\b|steptronic|\baut\.\s?prevod/.test(lower)) transmission = "automat";
  else if (/manual/.test(lower)) transmission = "manuál";

  return { model: findModel(brand, title), year, mileage_km: mileage, fuel, transmission, power_kw: powerKw && powerKw >= 20 && powerKw <= 600 ? powerKw : null };
}

export function parsePriceCzk(raw: string): number | null {
  if (!/kč/i.test(raw)) return null;
  const digits = raw.replace(/\D/g, "");
  const price = Number(digits);
  // Symbolic prices (1 Kč, "dohodou") would distort market medians.
  return digits && price >= 5_000 && price <= 50_000_000 ? price : null;
}

const optionalInt = z.preprocess((value) => (value === "" || value == null ? undefined : Number(value)), z.number().int().min(0).max(100_000_000).optional());
const optionalText = (max: number) => z.preprocess((value) => (typeof value === "string" && value.trim() ? value.trim() : undefined), z.string().max(max).optional());

export const aggregatorSearchSchema = z.object({
  q: optionalText(80),
  brand: optionalText(40),
  model: optionalText(40),
  fuel: z.preprocess((value) => (FUELS.includes(value as never) ? value : undefined), z.enum(FUELS).optional()),
  transmission: z.preprocess((value) => (TRANSMISSIONS.includes(value as never) ? value : undefined), z.enum(TRANSMISSIONS).optional()),
  yearFrom: optionalInt,
  yearTo: optionalInt,
  priceFrom: optionalInt,
  priceTo: optionalInt,
  kmFrom: optionalInt,
  kmTo: optionalInt,
  powerFrom: optionalInt,
  powerTo: optionalInt,
  status: z.preprocess((value) => (value === "removed" ? "removed" : "active"), z.enum(["active", "removed"])),
  sort: z.preprocess((value) => (["newest", "price_asc", "price_desc", "km_asc"].includes(String(value)) ? value : "newest"), z.enum(["newest", "price_asc", "price_desc", "km_asc"])),
  page: z.preprocess((value) => Math.min(500, Math.max(1, Math.trunc(Number(value)) || 1)), z.number()),
});

export type AggregatorSearch = z.infer<typeof aggregatorSearchSchema>;

export type PricePoint = { price_czk: number; recorded_at: string };
export type PriceStep = PricePoint & { change: number | null };

/** Price changes of one ad, oldest first; a repeated price is not a change. */
export function priceTimeline(points: PricePoint[]): PriceStep[] {
  const steps: PriceStep[] = [];
  for (const point of [...points].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))) {
    const previous = steps[steps.length - 1];
    if (previous?.price_czk === point.price_czk) continue;
    steps.push({ ...point, change: previous ? point.price_czk - previous.price_czk : null });
  }
  return steps;
}

/**
 * Decides when one ad is looked at again. A price that moved, or was never stored, restarts at the base delay;
 * each check that finds the same price doubles the wait, up to eight times the base. An unreadable price changes nothing.
 */
export function nextPriceCheck(storedPrice: number | null, readPrice: number | null, unchangedChecks: number, baseHours = 12): { unchangedChecks: number; delayHours: number } {
  const quiet = Math.min(3, Math.max(0, Math.trunc(unchangedChecks) || 0));
  const next = readPrice === null ? quiet : readPrice !== storedPrice ? 0 : Math.min(3, quiet + 1);
  return { unchangedChecks: next, delayHours: baseHours * 2 ** next };
}

export type ListingPriceWarning = { medianPrice: number; peerCount: number; percentBelow: number };

export type AggregatorListing = {
  id: string;
  url: string;
  title: string;
  snippet: string | null;
  image_url: string | null;
  brand: string | null;
  model: string | null;
  year: number | null;
  mileage_km: number | null;
  fuel: string | null;
  transmission: string | null;
  power_kw: number | null;
  price_czk: number | null;
  first_price_czk: number | null;
  /** Last time the source itself showed us this ad's price. */
  price_checked_at: string | null;
  locality: string | null;
  posted_on: string | null;
  first_seen_at: string;
  /** Estimated moment the ad disappeared: midway between the two checks below. */
  removed_at: string | null;
  /** Last check that still found the ad at its source. */
  last_confirmed_at: string;
  /** First check that found it gone. */
  removal_detected_at: string | null;
  status: string;
  source_name: string;
  price_history: PricePoint[];
  /** Present only for a sufficiently sampled advertised-price outlier. */
  price_warning?: ListingPriceWarning;
};

export type AggregatorOverview = {
  facets: Array<{ brand: string; model: string | null; listings: number }>;
  sources: Array<{ name: string; url: string; kind: string; last_run_at: string | null; last_status: string | null }>;
};

export type AggregatorStats = {
  activeCount: number;
  averagePrice: number | null;
  medianPrice: number | null;
  removedCount: number;
  averageDays: number | null;
  medianDays: number | null;
  medianRemovedPrice: number | null;
};

export type AggregatorMarketStatsRow = {
  active_count: number | string | null;
  average_price: number | string | null;
  median_price: number | string | null;
  removed_count: number | string | null;
  average_days: number | string | null;
  median_days: number | string | null;
  median_removed_price: number | string | null;
};

const marketNumber = (value: number | string | null | undefined) => (value == null ? null : Math.round(Number(value)));

/** Converts database aggregates to whole CZK and whole days, preserving missing samples as null. */
export function toAggregatorStats(summary?: AggregatorMarketStatsRow): AggregatorStats {
  return {
    activeCount: Number(summary?.active_count ?? 0),
    averagePrice: marketNumber(summary?.average_price),
    medianPrice: marketNumber(summary?.median_price),
    removedCount: Number(summary?.removed_count ?? 0),
    averageDays: marketNumber(summary?.average_days),
    medianDays: marketNumber(summary?.median_days),
    medianRemovedPrice: marketNumber(summary?.median_removed_price),
  };
}

export type AggregatorResults = {
  listings: AggregatorListing[];
  total: number;
  stats: AggregatorStats;
};

/** Whole days between the last check that still found the ad and the first that did not; the removal lies inside. */
export function removalWindowDays(listing: Pick<AggregatorListing, "last_confirmed_at" | "removal_detected_at">): number | null {
  if (!listing.removal_detected_at) return null;
  return Math.max(0, Math.ceil((Date.parse(listing.removal_detected_at) - Date.parse(listing.last_confirmed_at)) / 86_400_000));
}

/** Days from the posting date the source states (else our first sighting) to the ad's disappearance, or to now while it is on offer. */
export function daysOnMarket(listing: Pick<AggregatorListing, "posted_on" | "first_seen_at" | "removed_at">, now: Date): number {
  const start = new Date(listing.posted_on ?? listing.first_seen_at).getTime();
  const end = listing.removed_at ? new Date(listing.removed_at).getTime() : now.getTime();
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

/** Czech plural for a number of days: 1 den, 2–4 dny, otherwise dní. */
export function formatDays(days: number): string {
  return `${days} ${days === 1 ? "den" : days >= 2 && days <= 4 ? "dny" : "dní"}`;
}

/** "Same type" is brand + model; the narrower view adds production years within this many years of the car. */
export const TYPE_YEAR_SPAN = 2;
/** Fewer sold or offered cars than this is too thin to call an average. */
export const TYPE_MIN_SAMPLE = 3;

export const typePricesInputSchema = z.object({
  brand: z.string().trim().min(1).max(40),
  model: z.string().trim().min(1).max(40),
  year: z.number().int().min(1950).max(2100).optional(),
});

export type TypePricesRow = {
  sold_count: number | string | null;
  average_sold_price: number | string | null;
  median_sold_price: number | string | null;
  average_days: number | string | null;
  offered_count: number | string | null;
  average_offered_price: number | string | null;
  period_average_price: number | string | null;
  period_days: number | string | null;
  period_since: string | null;
};

/** Figures for one vehicle type over the last three months; "sold" means the ad disappeared from its source. */
export type TypePrices = {
  soldCount: number;
  averageSoldPrice: number | null;
  medianSoldPrice: number | null;
  averageDays: number | null;
  offeredCount: number;
  averageOfferedPrice: number | null;
  /** Average advertised price across the stored daily history of the type (all years). */
  periodAveragePrice: number | null;
  periodDays: number;
  periodSince: string | null;
};

export function toTypePrices(row?: TypePricesRow): TypePrices {
  return {
    soldCount: Number(row?.sold_count ?? 0),
    averageSoldPrice: marketNumber(row?.average_sold_price),
    medianSoldPrice: marketNumber(row?.median_sold_price),
    averageDays: marketNumber(row?.average_days),
    offeredCount: Number(row?.offered_count ?? 0),
    averageOfferedPrice: marketNumber(row?.average_offered_price),
    periodAveragePrice: marketNumber(row?.period_average_price),
    periodDays: Number(row?.period_days ?? 0),
    periodSince: row?.period_since ?? null,
  };
}

export type TypePriceReport = {
  model: TypePrices;
  /** Same model limited to nearby production years; null when the car's year is unknown. */
  years: (TypePrices & { yearFrom: number; yearTo: number }) | null;
};

/** The most telling average to hold a car's price against: sold cars before offered ones, nearby years before the whole model. */
export function typeBenchmark(report: TypePriceReport): { price: number; label: string } | null {
  const range = report.years ? `ročníků ${report.years.yearFrom}–${report.years.yearTo}` : "";
  const options: Array<[number, number | null, string]> = [
    ...(report.years ? [[report.years.soldCount, report.years.averageSoldPrice, `průměr prodaných vozů ${range}`] as [number, number | null, string]] : []),
    [report.model.soldCount, report.model.averageSoldPrice, "průměr prodaných vozů tohoto modelu"],
    ...(report.years ? [[report.years.offeredCount, report.years.averageOfferedPrice, `průměr nabízených vozů ${range}`] as [number, number | null, string]] : []),
    [report.model.offeredCount, report.model.averageOfferedPrice, "průměr nabízených vozů tohoto modelu"],
  ];
  for (const [count, price, label] of options) if (count >= TYPE_MIN_SAMPLE && price) return { price, label };
  return null;
}

/** Whole percent by which a price sits above (+) or below (−) an average. */
export function priceDifferencePercent(price: number | null, average: number | null): number | null {
  if (!price || !average) return null;
  return Math.round(((price - average) / average) * 100);
}

export type SimilarSearch = { brand: string; model?: string; yearFrom?: number; yearTo?: number; fuel?: string };

/** Filters that find cars like this one: same brand and model, nearby years, same fuel. Without a brand there is nothing to match on. */
export function similarSearch(listing: Pick<AggregatorListing, "brand" | "model" | "year" | "fuel">): SimilarSearch | null {
  if (!listing.brand) return null;
  return {
    brand: listing.brand,
    ...(listing.model ? { model: listing.model } : {}),
    ...(listing.year ? { yearFrom: listing.year - TYPE_YEAR_SPAN, yearTo: listing.year + TYPE_YEAR_SPAN } : {}),
    ...(listing.fuel ? { fuel: listing.fuel } : {}),
  };
}
