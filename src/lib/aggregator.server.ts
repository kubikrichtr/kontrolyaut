import { crawlSautoPages, MIN_LISTING_PRICE_CZK, SAUTO_PAGE_SIZE, sautoSmartPlan, type SautoPriceBand } from "./aggregator-sauto";
import { parseHTML } from "linkedom";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { extractVehicleFacts, isSameVehicle, knownBrand, nextPriceCheck, parsePriceCzk, type AggregatorListing, type VehicleIdentity } from "./aggregator";
import { listingPriceWarning } from "./aggregator-price-warning";
import { chooseRecommendations, pragueDayKey, type RecommendationBucket, type RecommendationCandidate } from "./aggregator-recommendations";
import { CARS_EU_ANON, CARS_EU_URL } from "./settings.server";
import { PHOTOS_PER_IDLE_RUN, TIPCARS_MIN_INTERVAL_HOURS, TipcarsExportError, runTipcars, storeTipcarsPhotos, tipcarsCode } from "./aggregator-tipcars.server";

// One scheduled run stays well under the hosting limit on outgoing requests.
const TARGETS_PER_RUN = 3;
const PAGES_PER_TARGET = 2;
export const RECHECKS_PER_RUN = 30;
export const RECHECK_AFTER_HOURS = 12;
const MAX_HTML_BYTES = 2_000_000;
export const ARVAL_SOURCE = "https://www.arvalauto.cz/nabidka-vozu/prodej/ojeta-vozidla/";
export const SBAZAR_SOURCE = "https://www.sbazar.cz/";
export const ANNONCE_SOURCE = "https://www.annonce.cz/auto-moto.html";
const DEFAULT_SOURCES = ["https://auto.bazos.cz/", "https://www.sauto.cz/", "https://www.tipcars.com/", ARVAL_SOURCE, SBAZAR_SOURCE, ANNONCE_SOURCE];
/** Arval lists 18 cars a page; six pages a run walk its whole offer in about a day. */
const ARVAL_PAGES_PER_RUN = 6;
export const TIPCARS_PENDING_STATUS = "Čeká na registrační kód schváleného XML-exportu TipCars; inzeráty se zatím nenačítají";
const SETTINGS_KEY = "aggregator_sources";
const INTERVAL_KEY = "aggregator_interval_hours";
const SAUTO_PAGES_KEY = "aggregator_sauto_pages_per_run";

export function parseCrawlInterval(value: string | null | undefined): number {
  const hours = Number(value);
  return Number.isInteger(hours) && hours >= 1 && hours <= 168 ? hours : 3;
}

/** Keep the page budget bounded so thirty rechecks still fit in one invocation. */
export function parseSautoPageCount(value: string | null | undefined): number {
  const pages = Number(value);
  return Number.isInteger(pages) && pages >= 3 && pages <= 8 ? pages : 6;
}

export function sourceIsDue(lastRunAt: string | null, hours: number, now: number): boolean {
  const last = lastRunAt ? Date.parse(lastRunAt) : NaN;
  return !Number.isFinite(last) || now - last >= hours * 3_600_000;
}

type Db = SupabaseClient<Database>;

export type ParsedListing = {
  external_id: string;
  url: string;
  title: string;
  snippet: string;
  image_url: string | null;
  brand: string | null;
  model: string | null;
  year: number | null;
  mileage_km: number | null;
  fuel: string | null;
  transmission: string | null;
  power_kw: number | null;
  price_czk: number | null;
  locality: string | null;
  postal_code: string | null;
  posted_on: string | null;
};

const clean = (value: string | null | undefined) => (value ?? "").replace(/\s+/g, " ").trim();

export function sourceKind(url: string): "bazos" | "sauto" | "tipcars" | "arval" | "sbazar" | "annonce" | "unsupported" {
  const host = new URL(url).hostname;
  if (["annonce.cz", "www.annonce.cz"].includes(host)) return "annonce";
  if (["sbazar.cz", "www.sbazar.cz"].includes(host)) return "sbazar";
  if (["arvalauto.cz", "www.arvalauto.cz"].includes(host)) return "arval";
  return host === "auto.bazos.cz" ? "bazos" : ["sauto.cz", "www.sauto.cz"].includes(host) ? "sauto" : ["tipcars.com", "www.tipcars.com"].includes(host) ? "tipcars" : "unsupported";
}

/** Pending integrations must not consume a turn meant for a working crawler; TipCars works once its export code is stored. */
export function canCrawlSource(kind: string, tipcarsReady?: boolean): boolean {
  return kind === "bazos" || kind === "sauto" || kind === "arval" || kind === "sbazar" || kind === "annonce" || (kind === "tipcars" && tipcarsReady === true);
}

/** TipCars export rules allow about two downloads a day, whatever the shared interval says. */
export function sourceInterval(kind: string, hours: number): number {
  return kind === "tipcars" ? Math.max(hours, TIPCARS_MIN_INTERVAL_HOURS) : hours;
}

export type CrawlLane = "scheduled" | "sauto";

/**
 * The Sauto lane always takes Sauto, because its own schedule sets the pace. The shared lane keeps the interval rule,
 * so Sauto is picked there only when its own schedule has stopped stamping it.
 */
export function pickCrawlSource<T extends { kind: string; last_run_at: string | null }>(rows: T[], lane: CrawlLane, intervalHours: number, now: number): T | undefined {
  if (lane === "sauto") return rows.find((row) => row.kind === "sauto");
  return rows.find((row) => sourceIsDue(row.last_run_at, sourceInterval(row.kind, intervalHours), now));
}

/** Splits the admin-entered list into valid HTTPS addresses; anything else is dropped. */
export function parseSourceList(raw: string | null | undefined): string[] {
  const urls = new Set<string>();
  for (const part of (raw ?? "").split(/[\s,;]+/)) {
    if (!part) continue;
    try {
      const url = new URL(part);
      if (url.protocol !== "https:" || url.username || url.password || url.port) continue;
      if (sourceKind(url.href) === "annonce") { urls.add(ANNONCE_SOURCE); continue; }
      url.hash = "";
      url.search = "";
      if (!url.pathname.endsWith("/")) url.pathname += "/";
      urls.add(url.href);
    } catch { /* Not an address. */ }
  }
  return [...urls].slice(0, 20);
}

const ANNONCE_DETAIL = /^\/inzerat\/[a-z0-9-]+-(\d+)-[a-z0-9]+\.html$/;

/** Always crawl passenger-car offers, not the mixed auto/moto landing page. */
export function annoncePageUrl(page: number): string {
  return page <= 1 ? "https://www.annonce.cz/osobni-auta.html" : `https://www.annonce.cz/osobni-auta$18.html?page=${Math.max(2, Math.trunc(page))}`;
}

export function nextAnnoncePage(cursor: number, pages: Array<{ hasNext: boolean } | null>): number {
  let next = Math.max(2, cursor);
  for (const page of pages) {
    if (!page) break;
    if (!page.hasNext) return 2;
    next += 1;
  }
  return next;
}

export function parseAnnonceListings(html: string, currentYear: number): { rows: ParsedListing[]; hasNext: boolean } {
  const { document } = parseHTML(html);
  const rows: ParsedListing[] = [];
  for (const card of document.querySelectorAll(".rows .box.ext-item")) {
    if (clean(card.querySelector(".request-type")?.textContent) !== "Nabídka") continue;
    const link = card.querySelector("h2 a");
    let url: URL;
    try { url = new URL(link?.getAttribute("href") ?? "", ANNONCE_SOURCE); } catch { continue; }
    const id = ANNONCE_DETAIL.exec(url.pathname)?.[1];
    const title = clean(link?.textContent).slice(0, 200);
    if (!id || !title || url.hostname !== "www.annonce.cz" || url.protocol !== "https:" || url.port || url.username || url.password) continue;
    const attr = (key: string) => clean(card.querySelector(`th[data-name-id="${key}"]`)?.nextElementSibling?.textContent);
    const brand = knownBrand(attr("manufacturer")) ?? knownBrand(title);
    const description = clean(card.querySelector(".ad-desc")?.textContent).replace(/\d+[.,]?\d*\s*kWh\b/gi, "");
    const facts = extractVehicleFacts(brand, `${title} ${attr("model")}`, description, currentYear);
    // Climatronic is climate control, not an S-tronic gearbox.
    facts.transmission = /\b(?:automat\w*|dsg|tiptronic|s-?tronic|cvt|steptronic)\b/i.test(`${title} ${description}`) ? "automat" : /\bmanu[áa]l\w*/i.test(description) ? "manuál" : null;
    const date = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/.exec(clean(card.querySelector(".ad-date")?.textContent));
    const image = card.querySelector(".thumbnail img")?.getAttribute("src") ?? "";
    // The free-form description can contain phones, VINs and names: persist only selected car facts.
    rows.push({ external_id: id, url: url.href, title, brand, ...facts,
      year: integer(Number(attr("year")), 1900, currentYear) ?? facts.year,
      mileage_km: attr("mileage") ? integer(Number(attr("mileage").replace(/\D/g, "")), 0, 2_000_000) : facts.mileage_km,
      snippet: [facts.fuel, facts.transmission, facts.power_kw ? `${facts.power_kw} kW` : null].filter(Boolean).join(", "),
      price_czk: parsePriceCzk(card.querySelector(".mini-sticker")?.textContent ?? ""),
      image_url: /^https:\/\/static\.annonce\.cz\/attachment\/[\d/]+\/[\d_]+\.jpg(?:\?|$)/.test(image) ? image : null,
      locality: clean(card.querySelector(".attrs td.right a")?.textContent).slice(0, 80) || null,
      postal_code: null, posted_on: date ? isoDate(`${date[3]}-${date[2]?.padStart(2, "0")}-${date[1]?.padStart(2, "0")}`) : null,
    });
  }
  return { rows, hasNext: document.querySelector("a.next-queue-page") !== null };
}

/** Require the same detail ID and a real heading; blocked/error pages never prove a sale. */
export function parseAnnonceCheck(html: string, url: string): ListingCheck {
  const { document } = parseHTML(html);
  const target = new URL(url);
  const id = ANNONCE_DETAIL.exec(target.pathname)?.[1];
  let canonicalId: string | undefined;
  const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute("href");
  try { if (canonical) { const address = new URL(canonical, url); if (address.hostname === target.hostname) canonicalId = ANNONCE_DETAIL.exec(address.pathname)?.[1]; } } catch { /* Invalid canonical. */ }
  if (!id || canonicalId !== id || !clean(document.querySelector("h1")?.textContent)) return { published: null, price: null };
  return { published: true, price: parsePriceCzk(document.querySelector("tr.price-row td")?.textContent ?? document.querySelector("strong.sticker")?.textContent ?? "") };
}

/** Passenger-car brand rubrics from the Bazoš Auto homepage menu. */
export function parseBazosCategories(html: string, baseUrl: string): Array<{ url: string; brand: string | null }> {
  const { document } = parseHTML(html);
  const heading = [...document.querySelectorAll(".nadpismenu")].find((node) => /Osobní auta/i.test(node.textContent ?? ""));
  const menu = heading?.nextElementSibling?.querySelector(".barvaleva");
  const targets: Array<{ url: string; brand: string | null }> = [];
  for (const child of menu?.children ?? []) {
    if (child.tagName === "BR") break; // Accessories, parts and wrecks follow the brand list.
    const href = child.getAttribute("href") ?? "";
    if (child.tagName !== "A" || !/^\/[a-z0-9]+\/$/.test(href)) continue;
    const name = clean(child.textContent);
    targets.push({ url: new URL(href, baseUrl).href, brand: /ostatní/i.test(name) ? null : name });
  }
  return targets;
}

export function parseBazosListings(html: string, pageUrl: string, brand: string | null, currentYear: number): ParsedListing[] {
  const { document } = parseHTML(html);
  const rows: ParsedListing[] = [];
  for (const card of document.querySelectorAll("div.inzeraty.inzeratyflex")) {
    const link = card.querySelector("h2.nadpis a");
    const href = link?.getAttribute("href") ?? "";
    const id = /\/inzerat\/(\d+)\//.exec(href)?.[1];
    const title = clean(link?.textContent).slice(0, 200);
    if (!id || !title) continue;
    const snippet = clean(card.querySelector(".popis")?.textContent).slice(0, 600);
    const date = /\[(\d{1,2})\.(\d{1,2})\.\s*(\d{4})\]/.exec(card.querySelector(".velikost10")?.textContent ?? "");
    const place = (card.querySelector(".inzeratylok")?.innerHTML ?? "").split(/<br\s*\/?>/i).map((part) => clean(part.replace(/<[^>]+>/g, "")));
    const image = card.querySelector("img.obrazek")?.getAttribute("src") ?? "";
    const facts = extractVehicleFacts(brand, title, snippet, currentYear);
    rows.push({
      external_id: id,
      url: new URL(href, pageUrl).href,
      title,
      snippet,
      image_url: /^https:\/\/www\.bazos\.cz\/img\//.test(image) ? image : null,
      brand,
      ...facts,
      price_czk: parsePriceCzk(card.querySelector(".inzeratycena")?.textContent ?? ""),
      locality: place[0]?.slice(0, 80) || null,
      postal_code: place[1]?.slice(0, 10) || null,
      posted_on: date ? `${date[3]}-${date[2]?.padStart(2, "0")}-${date[1]?.padStart(2, "0")}` : null,
    });
  }
  return rows;
}

const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === "string" ? clean(value) : "";
const cb = (value: unknown) => text(object(value)["name"]);
const integer = (value: unknown, min: number, max: number): number | null => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;
const isoDate = (value: unknown): string | null => {
  const date = text(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) ? date : null;
};

/** Public search JSON only: select car facts, never seller profiles or contact fields. */
export function parseSautoListings(payload: unknown, currentYear: number): { rows: ParsedListing[]; total: number } {
  const data = object(payload);
  const total = integer(object(data["pagination"])["total"], 0, 10_000_000);
  if (!Array.isArray(data["results"]) || total === null || (data["status_code"] !== undefined && data["status_code"] !== 200)) throw new Error("Invalid Sauto search response");
  const rows: ParsedListing[] = [];
  for (const raw of data["results"]) {
    const item = object(raw);
    const id = integer(item["id"], 1, Number.MAX_SAFE_INTEGER);
    const title = text(item["name"]).slice(0, 200);
    const category = object(item["category"]);
    if (!id || !title || category["id"] !== 838 || (item["deal_type"] !== undefined && item["deal_type"] !== "sale") || (item["status"] !== undefined && item["status"] !== "active")) continue;
    const manufacturer = object(item["manufacturer_cb"]);
    const model = object(item["model_cb"]);
    const brandSlug = text(manufacturer["seo_name"]);
    const modelSlug = text(model["seo_name"]);
    if (!/^[a-z0-9-]+$/.test(brandSlug) || !/^[a-z0-9-]+$/.test(modelSlug)) continue;
    const brand = cb(manufacturer) || null;
    const snippet = text(item["additional_model_name"]).slice(0, 600);
    const facts = extractVehicleFacts(brand, title, snippet, currentYear);
    const production = isoDate(item["manufacturing_date"]) ?? isoDate(item["in_operation_date"]);
    const year = production ? integer(Number(production.slice(0, 4)), 1900, currentYear) : null;
    const fuelName = cb(item["fuel_cb"]).toLowerCase();
    const fuel = /hybrid/.test(fuelName) ? "hybrid" : /elektro/.test(fuelName) ? "elektro" : /lpg|cng/.test(fuelName) ? "plyn" : /nafta|diesel/.test(fuelName) ? "diesel" : /benz/.test(fuelName) ? "benzín" : facts.fuel;
    const gearbox = cb(item["gearbox_cb"]).toLowerCase();
    const transmission = /automat/.test(gearbox) ? "automat" : /manu/.test(gearbox) ? "manuál" : facts.transmission;
    const locality = object(item["locality"]);
    const firstImage = Array.isArray(item["images"]) ? object(item["images"][0]) : {};
    const image = text(firstImage["url"]);
    let imageUrl: string | null = null;
    try {
      const url = new URL(image.startsWith("//") ? `https:${image}` : image);
      if (url.protocol === "https:" && !url.username && !url.password && !url.port && /(?:^|\.)sdn\.cz$/.test(url.hostname)) {
        // The untransformed originals are private; use Sauto's public thumbnail format.
        url.search = "?fl=exf|res,360,270,3|jpg,80,,1";
        imageUrl = url.href;
      }
    } catch { /* Missing or untrusted image. */ }
    rows.push({
      external_id: String(id), url: `https://www.sauto.cz/osobni/detail/${brandSlug}/${modelSlug}/${id}`,
      title, snippet, brand, model: cb(model).slice(0, 40) || facts.model, year,
      mileage_km: integer(item["tachometer"], 0, 2_000_000), fuel, transmission,
      power_kw: integer(item["engine_power"], 1, 2_000) ?? facts.power_kw,
      price_czk: item["price_by_agreement"] === true ? null : integer(item["price"], 5_000, 50_000_000),
      image_url: imageUrl, locality: (text(locality["municipality"]) || text(locality["district"])).slice(0, 80) || null,
      postal_code: text(locality["zip"]).slice(0, 10) || null, posted_on: isoDate(item["create_date"]),
    });
  }
  return { rows, total };
}

/** Public JSON only; a bounded fresh window plus a rotating window covers older ads. */
export function sbazarPageUrl(host: string, offset: number, limit = 16): string {
  if (!["sbazar.cz", "www.sbazar.cz"].includes(host)) throw new Error("Unexpected Sbazar host");
  return `https://${host}/api/v1/items/search?category_id=170&limit=${Math.min(16, Math.max(1, limit))}&offset=${Math.max(0, Math.trunc(offset) || 0)}&sort=-create_date`;
}

export function nextSbazarCursor(cursor: number, count: number, total: number): number {
  const next = Math.max(8, Math.trunc(cursor) || 8) + count;
  return count === 0 || next >= total ? 8 : next;
}

export const SBAZAR_PHOTO_VARIANT = "?fl=exf|crr,1.33333,2|res,640,480,1|wrm,/watermark/sbazar.png,10,10|webp,75";
const SBAZAR_CAR_CATEGORIES = new Set([170, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162, 163, 171, 172, 173, 192, 193, 194, 195, 196, 197, 198, 199, 208, 209, 211, 212, 213, 214, 215, 216, 217, 218, 227, 263, 293, 747, 808, 809, 810, 811, 812, 848, 849, 850]);
const SBAZAR_PARTS = /(?:na|náhradní) díly|rozprod[aá]|rozeb[ií]r|(?:přední|zadní) (?:sklo|nárazník|světlo)|autorádio|motor samotný|poptáv|koupím/i;
// Accessories and collectibles that sellers file under a car brand. Cars are advertised with the same words
// ("zimní kola, střešní nosič"), so the words only count for ads priced below a car (see sbazarCarEvidence).
const SBAZAR_ACCESSORIES = /\b(?:motorov\S* olej\S*|olej\S* (?:castrol|shell|mobil|motul|total|elf)|reproduktor\S*|subwoofer\S*|zesilovač\S*|medail\S*|plaket\S*|odznak\S*|prospekt\S*|katalog\S*|příručk\S*|autosedačk\S*|autopotah\S*|autokober\S*|autobaterie|autonabíječk\S*|gumové koberce|sněhové řetězy)(?![\p{L}\d])|(?:^|[^\p{L}\d])(?:střešní (?:koš|nosič\S*|box|příčníky)|nosič (?:kol|lyží)|(?:alu |ocelov\S* |zimní |letní )?(?:kola|disky|ráfky|pneu\S*|pneumatiky) (?:na|pro)|potahy (?:na|do|pro)|koberce (?:na|do|pro)|tažné zařízení (?:na|pro)|model\S* (?:auta|autíčk\S*)|1\s*:\s*(?:18|24|43|64|87))(?![\p{L}\d])/iu;
/** Private sellers also list cheap goods here; an ad without a car's price or its year and mileage is not a car offer. */
export function sbazarCarEvidence(title: string, price: number | null, year: number | null, mileageKm: number | null): boolean {
  if ((price === null || price < 30_000) && SBAZAR_ACCESSORIES.test(title)) return false;
  return (price !== null && price >= 10_000) || (year !== null && mileageKm !== null);
}

function sbazarCar(item: Record<string, unknown>): boolean {
  return SBAZAR_CAR_CATEGORIES.has(Number(object(item["category"])["id"])) && !SBAZAR_PARTS.test(text(item["name"])) && !(SBAZAR_ACCESSORIES.test(text(item["name"])) && !((integer(item["price"], 30_000, 50_000_000) ?? 0) > 0 && item["price_by_agreement"] !== true)) && item["sold"] !== true && (item["status"] === undefined || item["status"] === "active");
}

export function parseSbazarListings(payload: unknown, host: string): { candidates: Array<{ id: string; url: string }>; count: number; total: number } {
  if (!["sbazar.cz", "www.sbazar.cz"].includes(host)) throw new Error("Unexpected Sbazar host");
  const offers = object(payload);
  const total = integer(object(offers["pagination"])["total"], 0, 10_000_000);
  if (!Array.isArray(offers["results"]) || total === null || (offers["status_code"] !== undefined && offers["status_code"] !== 200)) throw new Error("Invalid Sbazar list");
  const candidates: Array<{ id: string; url: string }> = [];
  for (const raw of offers["results"]) {
    const item = object(raw);
    const id = integer(item["id"], 1, Number.MAX_SAFE_INTEGER);
    const slug = text(item["seo_name"]);
    if (!id || !slug.startsWith(`${id}-`) || !/^[a-z0-9-]+$/.test(slug) || !sbazarCar(item)) continue;
    candidates.push({ id: String(id), url: `https://${host}/inzerat/${slug}` });
  }
  return { candidates, count: offers["results"].length, total };
}

function sbazarDetailItem(payload: unknown, id: string): Record<string, unknown> {
  const data = object(payload);
  const item = object(data["result"]);
  if ((data["status_code"] !== undefined && data["status_code"] !== 200) || String(item["id"]) !== id) throw new Error("Sbazar ID mismatch");
  return item;
}

/** Only selected car facts are persisted; contact details, VIN and seller profiles are discarded. */
export function parseSbazarDetail(payload: unknown, url: string, currentYear: number): ParsedListing | null {
  const target = new URL(url);
  if (!["sbazar.cz", "www.sbazar.cz"].includes(target.hostname) || target.protocol !== "https:") throw new Error("Unexpected Sbazar address");
  const id = /^\/inzerat\/(\d+)-/.exec(target.pathname)?.[1];
  if (!id) throw new Error("Invalid Sbazar detail URL");
  const item = sbazarDetailItem(payload, id);
  if (!sbazarCar(item)) return null;
  const title = text(item["name"]).slice(0, 200);
  if (!title) return null;
  const description = text(item["description"]);
  const brand = knownBrand(text(object(item["manufacturer_cb"])["name"])) ?? knownBrand(title) ?? (Number(object(item["category"])["id"]) === 170 ? null : text(object(item["category"])["name"]) || null);
  const facts = extractVehicleFacts(brand, title.replace(/\d+(?:[.,]\d+)?\s*kwh\b/gi, ""), description.replace(/\d+(?:[.,]\d+)?\s*kwh\b/gi, ""), currentYear);
  const registered = /(?:v provozu od|první registrace)\s*:\s*\d{1,2}\.\d{1,2}\.(\d{4})/i.exec(description)?.[1];
  const production = /(?:\brok(?: výroby)?|\br\.?\s*v\.?)\s*:?\s*((?:19|20)\d{2})/i.exec(description)?.[1];
  const year = (production ? integer(Number(production), 1900, currentYear) : null) ?? (registered ? integer(Number(registered), 1900, currentYear) : null) ?? facts.year;
  const gearbox = /Převodovka\s*:\s*(Manuální|Automatická)/i.exec(description)?.[1];
  const transmission = gearbox ? (/manu/i.test(gearbox) ? "manuál" : "automat") : facts.transmission;
  const image = Array.isArray(item["images"]) ? text(object(item["images"][0])["url"]) : "";
  let imageUrl: string | null = null;
  try {
    const photo = new URL(image.startsWith("//") ? `https:${image}` : image);
    if (photo.protocol === "https:" && /(?:^|\.)sdn\.cz$/.test(photo.hostname) && !photo.username && !photo.password && !photo.port) {
      // The image server accepts only the exact variants Sbazar itself uses; this is its own 4:3 detail photo.
      photo.search = SBAZAR_PHOTO_VARIANT;
      imageUrl = photo.href;
    }
  } catch { /* Missing photo. */ }
  const price = item["price_by_agreement"] === true ? null : integer(item["price"], 5_000, 50_000_000);
  if (!sbazarCarEvidence(title, price, year, facts.mileage_km)) return null;
  const locality = object(item["locality"]);
  const snippet = [year ? `Rok ${year}` : "", facts.mileage_km !== null ? `${facts.mileage_km} km` : "", facts.fuel, transmission, facts.power_kw ? `${facts.power_kw} kW` : ""].filter(Boolean).join(", ");
  return { external_id: id, url, title, snippet, brand, ...facts, model: text(object(item["model_cb"])["name"]).slice(0, 40) || facts.model, year, transmission,
    price_czk: price, image_url: imageUrl,
    locality: (text(locality["municipality"]) || text(locality["district"])).slice(0, 80) || null, postal_code: text(locality["zip"]).slice(0, 10) || null, posted_on: isoDate(item["create_date"]) };
}

const ARVAL_DETAIL = /^\/cz\/prodej\/ojeta-vozidla\/[a-z0-9-]+\/[a-z0-9-]+\/(\d+)\/cena-s-dph\/$/;

/** Cars on one page of Arval's used-car list. Only what the card shows about the car is kept; `hasNext` is false on the last page. */
export function parseArvalListings(html: string, pageUrl: string, currentYear: number): { rows: ParsedListing[]; hasNext: boolean } {
  const { document } = parseHTML(html);
  const rows: ParsedListing[] = [];
  for (const link of document.querySelectorAll("a[data-offer-button]")) {
    const href = link.getAttribute("href") ?? "";
    const id = ARVAL_DETAIL.exec(href)?.[1];
    const card = link.closest(".content-container");
    const title = clean(card?.querySelector("h2")?.textContent).slice(0, 200);
    if (!id || !card || !title) continue;
    const variant = clean(card.querySelector(".model-info")?.textContent);
    const usage = [...card.querySelectorAll(".title-info .info > div")].map((node) => clean(node.textContent)).filter(Boolean).join(", ");
    const details = [...card.querySelectorAll(".info2 > div")].filter((node) => !node.classList.contains("leasing")).map((node) => clean(node.textContent)).filter(Boolean);
    const snippet = [variant, ...details, usage].filter(Boolean).join(", ").slice(0, 600);
    const brand = knownBrand(title) ?? title.split(" ")[0] ?? null;
    // "XC 40" and "ID. 4" are written with a space here; the model list knows them joined.
    const facts = extractVehicleFacts(brand, `${title} ${title.replace(/([A-Za-z.]) (?=\d)/g, "$1")}`, snippet, currentYear);
    const registered = /v provozu od:\s*\d{2}\/(\d{4})/.exec(usage)?.[1];
    const mileage = /(\d[\d\s\u00a0]*)km/.exec(usage)?.[1]?.replace(/\D/g, "");
    const fuelText = details.join(" ").toLowerCase();
    const image = card.querySelector(".photo img")?.getAttribute("src") ?? "";
    rows.push({
      external_id: id, url: new URL(href, pageUrl).href, title, snippet, brand, model: facts.model,
      year: registered ? integer(Number(registered), 1990, currentYear) : null,
      mileage_km: mileage ? integer(Number(mileage), 0, 2_000_000) : null,
      fuel: /hybrid/.test(fuelText) ? "hybrid" : /elektro/.test(fuelText) ? "elektro" : /lpg|cng/.test(fuelText) ? "plyn" : /nafta|diesel/.test(fuelText) ? "diesel" : /benz/.test(fuelText) ? "benzín" : facts.fuel,
      transmission: /automat/.test(fuelText) ? "automat" : /manu/.test(fuelText) ? "manuál" : facts.transmission,
      power_kw: facts.power_kw,
      price_czk: parsePriceCzk(card.querySelector(".prices p.price")?.textContent ?? ""),
      image_url: /^\/image\/[\w().%-]+\.webp$/.test(image) ? new URL(image, pageUrl).href : null,
      // The card names neither a place nor the day the offer was posted.
      locality: null, postal_code: null, posted_on: null,
    });
  }
  return { rows, hasNext: document.querySelector("a.productPaginationNextButton") !== null };
}

/** The pages of Arval's list one run reads, starting where the last run stopped. */
export function arvalPages(cursor: number, count = ARVAL_PAGES_PER_RUN): number[] {
  const start = Math.max(1, Math.trunc(cursor) || 1);
  return Array.from({ length: count }, (_, index) => start + index);
}

/** Next start page: past the pages that loaded, back to 1 after the last page or when the start page itself no longer exists. */
export function nextArvalPage(cursor: number, pages: Array<{ hasNext: boolean } | null>): number {
  let next = Math.max(1, Math.trunc(cursor) || 1);
  for (const [index, page] of pages.entries()) {
    if (!page) return index === 0 ? 1 : next;
    if (!page.hasNext) return 1;
    next += 1;
  }
  return next;
}

/** The price with VAT that an Arval offer page states for the car itself. */
export function parseArvalDetailPrice(html: string): number | null {
  const match = /data-with-vat[\s\S]{0,800}?data-price-value-text>([^<]*)</.exec(html);
  return match?.[1] ? parsePriceCzk(match[1]) : null;
}

export function sautoSearchUrl(host: string, offset: number, band?: SautoPriceBand & { brand?: string | null }): string {
  if (!["sauto.cz", "www.sauto.cz"].includes(host)) throw new Error("Unexpected Sauto host");
  const pageOffset = Math.trunc(offset);
  if (!Number.isFinite(pageOffset) || pageOffset < 0 || pageOffset > 9_800) throw new Error("Sauto offset outside the public limit");
  const params = new URLSearchParams({ category_id: "838", limit: String(SAUTO_PAGE_SIZE), offset: String(pageOffset), sort: "-create_date" });
  params.set("price_from", String(Math.max(MIN_LISTING_PRICE_CZK, band?.from ?? MIN_LISTING_PRICE_CZK)));
  if (band?.to !== null && band?.to !== undefined) params.set("price_to", String(band.to));
  if (band?.brand) params.set("manufacturer_model_seo", band.brand);
  return `https://${host}/api/v1/items/search?${params.toString()}`;
}

async function fetchSourcePage(url: string, host: string, json = false): Promise<string> {
  if (new URL(url).hostname !== host || !url.startsWith("https://")) throw new Error("Unexpected address");
  const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000), headers: { Accept: json ? "application/json" : "text/html", "Accept-Language": "cs-CZ,cs;q=0.9", "User-Agent": "Mozilla/5.0 (compatible; kontrolyaut.cz srovnavac)" } });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`Source answered ${response.status}`);
  }
  return readBounded(response.body);
}

async function readBounded(body: ReadableStream<Uint8Array>): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let html = "";
  let bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_HTML_BYTES) throw new Error("Source page too large");
      html += decoder.decode(chunk.value, { stream: true });
    }
  } finally { await reader.cancel(); }
  return html + decoder.decode();
}

/**
 * true = the source still shows the ad, false = the source itself says it is gone, null = could not tell.
 * Bazoš sends a deleted ad to its keyword search and answers 404 when only the title changed;
 * Sauto keeps answering 200 for an ad it has deactivated, so its status field decides.
 */
export async function isListingPublished(url: string, host: string): Promise<boolean | null> {
  return (await checkListing(url, host)).published;
}

/** The price a Bazoš ad page states in its own details table, not the prices of the similar ads below it. */
export function parseBazosDetailPrice(html: string): number | null {
  const match = /Cena:\s*<\/td>[\s\S]{0,200}?<span translate="no">([^<]*)<\/span>/.exec(html);
  return match?.[1] ? parsePriceCzk(match[1]) : null;
}

/** The car a Bazoš ad page shows now: the brand rubric from its breadcrumb and the model named in its heading. */
export function parseBazosDetailVehicle(html: string, currentYear: number): VehicleIdentity | null {
  const heading = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "";
  const end = heading.lastIndexOf(" - ");
  const title = clean(end > 0 ? heading.slice(0, end) : "");
  const rubric = /<div class="drobky">[\s\S]{0,400}?<a href="https:\/\/auto\.bazos\.cz\/[a-z0-9]+\/"[^>]*>([^<]+)<\/a>/.exec(html)?.[1];
  if (!title || !rubric) return null;
  const name = clean(rubric);
  const brand = /ostatní/i.test(name) ? null : name;
  return { brand, model: extractVehicleFacts(brand, title, "", currentYear).model };
}

/** `vehicle` is set only where the source can swap the car under an unchanged ad number. */
export type ListingCheck = { published: boolean | null; price: number | null; vehicle?: VehicleIdentity };

/** One request per ad answers both questions: is it still on offer, and for how much. A price we cannot read stays null. */
export async function checkListing(url: string, host: string): Promise<ListingCheck> {
  const none = (published: boolean | null): ListingCheck => ({ published, price: null });
  try {
    const target = new URL(url);
    if (target.hostname !== host) return none(null);
    const kind = sourceKind(url);
    if (!canCrawlSource(kind)) return none(null);
    if (kind === "annonce" && (target.protocol !== "https:" || !ANNONCE_DETAIL.test(target.pathname))) return none(null);
    const id = /\/(\d+)$/.exec(target.pathname)?.[1];
    const sbazarId = kind === "sbazar" ? /^\/inzerat\/(\d+)-/.exec(target.pathname)?.[1] : null;
    if (kind === "sbazar" && (!sbazarId || target.protocol !== "https:")) return none(null);
    const checkUrl = kind === "sbazar" ? `https://${host}/api/v1/items/${sbazarId}` : kind === "sauto" && id ? `https://${host}/api/v1/items/${id}` : url;
    const response = await fetch(checkUrl, { redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { Accept: kind === "sauto" || kind === "sbazar" ? "application/json" : "text/html", "User-Agent": "Mozilla/5.0 (compatible; kontrolyaut.cz srovnavac)" } });
    const { status } = response;
    if (kind === "annonce") {
      if (status === 410) { await response.body?.cancel(); return none(false); }
      if (status !== 200 || !response.body) { await response.body?.cancel(); return none(null); }
      return parseAnnonceCheck(await readBounded(response.body), url);
    }
    if (kind === "sbazar") {
      if (status === 404 || status === 410) { await response.body?.cancel(); return none(false); }
      if (status !== 200 || !response.body) { await response.body?.cancel(); return none(null); }
      const item = sbazarDetailItem(JSON.parse(await readBounded(response.body)), sbazarId!);
      if (item["sold"] === true || item["status"] === "inactive" || item["status"] === "deleted") return none(false);
      if (item["status"] !== "active") return none(null);
      return { published: true, price: item["price_by_agreement"] === true ? null : integer(item["price"], 5_000, 50_000_000) };
    }
    if (status === 200 && kind === "sauto" && response.body) {
      const item = object(object(JSON.parse(await readBounded(response.body)))["result"]);
      const state = item["status"];
      if (state !== "active") return none(typeof state === "string" && state ? false : null);
      return { published: true, price: item["price_by_agreement"] === true ? null : integer(item["price"], 5_000, 50_000_000) };
    }
    if (status === 200 && (kind === "bazos" || kind === "arval")) {
      let price: number | null = null;
      // The answer alone proves the ad is on offer; an unreadable page only leaves the price unknown.
      let vehicle: VehicleIdentity | null = null;
      if (response.body) try {
        const page = await readBounded(response.body);
        price = kind === "arval" ? parseArvalDetailPrice(page) : parseBazosDetailPrice(page);
        if (kind === "bazos") vehicle = parseBazosDetailVehicle(page, new Date().getFullYear());
      } catch { /* Keep the last known price. */ }
      return vehicle ? { published: true, price, vehicle } : { published: true, price };
    }
    await response.body?.cancel();
    if (status === 410 || (status === 404 && kind !== "bazos")) return none(false);
    if (kind === "arval" && status >= 300 && status < 400) {
      // A sold car's address forwards to the general offer; a forward that keeps the car's number only renamed the page.
      const next = new URL(response.headers.get("location") ?? "", checkUrl);
      const carId = ARVAL_DETAIL.exec(target.pathname)?.[1];
      if (!carId || next.hostname !== host) return none(null);
      return none(ARVAL_DETAIL.exec(next.pathname)?.[1] === carId ? null : false);
    }
    if (kind === "bazos" && (status === 301 || status === 302)) {
      const next = new URL(response.headers.get("location") ?? "", checkUrl);
      return none(next.hostname === host && next.pathname.startsWith("/inzeraty/") ? false : null);
    }
    return none(null);
  } catch { return none(null); }
}

export async function readConfiguredSources(): Promise<{ urls: string[]; intervalHours: number; sautoPages: number }> {
  try {
    const response = await fetch(`${CARS_EU_URL}/rest/v1/ka_settings?select=key,value&key=in.(${SETTINGS_KEY},${INTERVAL_KEY},${SAUTO_PAGES_KEY})`, { headers: { apikey: CARS_EU_ANON, Authorization: `Bearer ${CARS_EU_ANON}` }, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) {
      console.error(`aggregator sources read failed [${response.status}]: ${await response.text()}`);
      return { urls: DEFAULT_SOURCES, intervalHours: 3, sautoPages: 6 };
    }
    const rows = (await response.json()) as Array<{ key: string; value: string | null }>;
    const urls = parseSourceList(rows.find((row) => row.key === SETTINGS_KEY)?.value);
    return { urls: urls.length ? urls : DEFAULT_SOURCES, intervalHours: parseCrawlInterval(rows.find((row) => row.key === INTERVAL_KEY)?.value), sautoPages: parseSautoPageCount(rows.find((row) => row.key === SAUTO_PAGES_KEY)?.value) };
  } catch (error) {
    console.error("aggregator sources read error", error);
    return { urls: DEFAULT_SOURCES, intervalHours: 3, sautoPages: 6 };
  }
}

function fail(step: string, error: { message: string } | null): void {
  if (error) throw new Error(`${step}: ${error.message}`);
}

export type RunLog = {
  mode?: "scheduled" | "sauto-catchup" | "sauto" | "sauto-recheck"; outcome: "ok" | "partial" | "failed" | "idle";
  loaded?: number; added?: number; checked?: number; price_changes?: number; removed?: number; unclear?: number;
  requests?: number; failed_pages?: number; crawl_offset?: number; next_position?: string;
};

/** One database call appends the run to the public history and, when asked, stamps the source's last status. */
async function logRun(db: Db, sourceId: string, status: string, touch: boolean, startedAt: string, run: RunLog): Promise<{ message: string } | null> {
  return (await db.rpc("aggregator_log_run", { p_source_id: sourceId, p_status: status, p_touch: touch, p_run: { mode: "scheduled", ...run, started_at: startedAt } })).error;
}

/** Shared by the scheduled writer and the read-only live verification. */
export async function readSautoBatch(cursor: number, pageCount: number, currentYear: number, host = "www.sauto.cz") {
  return crawlSautoPages(cursor, parseSautoPageCount(String(pageCount)), async (offset, band) => {
    try { return parseSautoListings(JSON.parse(await fetchSourcePage(sautoSearchUrl(host, offset, band), host, true)), currentYear); }
    catch (error) { console.error("aggregator Sauto page failed", offset, error); return null; }
  });
}

/** One authenticated catch-up request: eight pages, no old-ad rechecks or source rotation. */
export async function runSautoCatchup(db: Db, readBatch = readSautoBatch) {
  const startedAt = new Date().toISOString();
  const { urls } = await readConfiguredSources();
  const found = await db.from("aggregator_sources").select("id, url, crawl_offset").eq("kind", "sauto").eq("active", true).in("url", urls).limit(1).maybeSingle();
  fail("catchup source", found.error);
  const source = found.data;
  if (!source) throw new Error("Sauto is not an active configured source");
  try {
    return await sautoCatchupBatch(db, source, startedAt, readBatch);
  } catch (error) {
    // The history is public, so a failed batch gets a fixed text instead of the raw error.
    const text = error instanceof Error ? error.message : "";
    const reason = text.startsWith("Concurrent") ? "souběžně běžel jiný běh, pozice se neposunula" : text.includes("could not read") ? "Sauto neodpovědělo" : "uložení se nezdařilo, pozice se neposunula";
    const logged = await logRun(db, source.id, `Jednorázové dotažení se nezdařilo: ${reason}`, false, startedAt, { mode: "sauto-catchup", outcome: "failed", crawl_offset: source.crawl_offset });
    if (logged) console.error("aggregator run log failed", logged.message);
    throw error;
  }
}

async function sautoCatchupBatch(db: Db, source: { id: string; url: string; crawl_offset: number }, startedAt: string, readBatch: typeof readSautoBatch) {
  const batch = await readBatch(source.crawl_offset, 8, new Date().getUTCFullYear(), new URL(source.url).hostname);
  if (!batch.rows.length && batch.failures) throw new Error("Sauto catchup could not read any listings");
  const rows = [...new Map(batch.rows.map((row) => [row.external_id, row])).values()];
  const ingest = await db.rpc("aggregator_ingest", { p_source_id: source.id, p_rows: rows });
  fail("catchup ingest", ingest.error);
  const next = sautoSmartPlan(batch.cursor);
  const status = `Jednorázové dotažení: načteno ${rows.length} inzerátů (${ingest.data ?? 0} nových); ${batch.coveragePages} postupných stránek; pokračování ${next.band.brand ?? "všechny značky"} ${next.band.from ?? 0}–${next.band.to ?? "bez stropu"} Kč, posun ${next.offset}; neúspěšných stránek ${batch.failures}`;
  // Only advance after ingestion, and never overwrite progress from another invocation.
  const saved = await db.from("aggregator_sources").update({ crawl_offset: batch.cursor, last_run_at: new Date().toISOString(), last_status: status }).eq("id", source.id).eq("crawl_offset", source.crawl_offset).select("id");
  fail("catchup progress", saved.error);
  if (!saved.data?.length) throw new Error("Concurrent Sauto run; stop catchup and read the saved cursor again");
  const logged = await logRun(db, source.id, status, false, startedAt, {
    mode: "sauto-catchup", outcome: batch.failures ? "partial" : "ok", loaded: rows.length, added: ingest.data ?? 0,
    requests: batch.requests, failed_pages: batch.failures, crawl_offset: batch.cursor,
    next_position: `${next.band.brand ?? "všechny značky"} ${next.band.from ?? 0}–${next.band.to ?? "bez stropu"} Kč, posun ${next.offset}`,
  });
  // The ads are already stored; a missing history row must not fail the batch.
  if (logged) console.error("aggregator run log failed", logged.message);
  return { source: source.url, status, loaded: rows.length, added: ingest.data ?? 0, requests: batch.requests, failures: batch.failures, cursor: batch.cursor, next };
}

/** Shared bounded recheck writer; never moves or stamps the crawl cursor. */
export async function recheckSourceListings(db: Db, sourceId: string, host: string, check = checkListing) {
  // Ads whose price keeps still wait longer between checks, so the fixed budget goes to the ones that move.
  const due = await db.from("aggregator_listings").select("id, url, price_czk, unchanged_checks, brand, model").eq("source_id", sourceId).eq("status", "active")
    .lte("next_check_at", new Date().toISOString()).order("next_check_at", { ascending: true }).order("id", { ascending: true }).limit(RECHECKS_PER_RUN);
  fail("recheck read", due.error);
  const alive: Array<{ id: string; price_czk: number | null; unchanged_checks: number; next_check_at: string }> = [];
  const gone: string[] = [];
  // An unclear answer goes to the back of the queue so it cannot block the ads behind it.
  const unknown: string[] = [];
  // The host allows only a handful of requests in flight at once.
  for (let start = 0; start < (due.data ?? []).length; start += 6) {
    const batch = (due.data ?? []).slice(start, start + 6);
    const checks = await Promise.all(batch.map((listing) => check(listing.url, host)));
    batch.forEach((listing, index) => {
      const check = checks[index];
      // The ad number now sells another car: the stored one is no longer on offer and must not inherit the new price.
      if (check?.published === true && check.vehicle && !isSameVehicle(listing, check.vehicle)) gone.push(listing.id);
      else if (check?.published === true) {
        const next = nextPriceCheck(listing.price_czk, check.price, listing.unchanged_checks, RECHECK_AFTER_HOURS);
        alive.push({ id: listing.id, price_czk: check.price, unchanged_checks: next.unchangedChecks, next_check_at: new Date(Date.now() + next.delayHours * 3_600_000).toISOString() });
      } else (check?.published === false ? gone : unknown).push(listing.id);
    });
  }
  let priceChanges = 0;
  if (alive.length || gone.length || unknown.length) {
    const recorded = await db.rpc("aggregator_record_checks", { p_alive: alive, p_gone: gone, p_unknown: unknown });
    fail("recheck write", recorded.error);
    priceChanges = recorded.data ?? 0;
  }

  return { checked: alive.length + gone.length, price_changes: priceChanges, removed: gone.length, unclear: unknown.length, requests: (due.data ?? []).length };
}

/** Sauto maintenance is independent of catalog ingestion and its last-run timestamp. */
export async function runSautoRecheck(db: Db, check = checkListing) {
  const startedAt = new Date().toISOString();
  const { urls } = await readConfiguredSources();
  const found = await db.from("aggregator_sources").select("id, url").eq("kind", "sauto").eq("active", true).in("url", urls).limit(1).maybeSingle();
  fail("recheck source", found.error);
  const source = found.data;
  if (!source) return { source: null, status: "Sauto není mezi aktivními zdroji" };
  try {
    const counts = await recheckSourceListings(db, source.id, new URL(source.url).hostname, check);
    const status = `Sauto – ověřování: ověřeno ${counts.checked}, změn ceny ${counts.price_changes}, zmizelo ${counts.removed}, nejasných ${counts.unclear}`;
    fail("recheck log", await logRun(db, source.id, status, false, startedAt, { mode: "sauto-recheck", outcome: counts.requests ? "ok" : "idle", loaded: 0, added: 0, ...counts }));
    return { source: source.url, status, ...counts };
  } catch (error) {
    await logRun(db, source.id, "Ověřování Sauto se nezdařilo, zkusíme to při dalším běhu", false, startedAt, { mode: "sauto-recheck", outcome: "failed", loaded: 0, added: 0 });
    throw error;
  }
}

export async function runAggregator(db: Db, lane: CrawlLane = "scheduled", readBatch = readSautoBatch): Promise<{ source: string | null; status: string }> {
  const startedAt = new Date().toISOString();
  const { urls, intervalHours, sautoPages } = await readConfiguredSources();
  const exportCode = tipcarsCode(process.env["TIPCARS_EXPORT_CODE"]);
  const ready = (kind: string) => canCrawlSource(kind, exportCode !== "");
  const upsert = await db.from("aggregator_sources").upsert(
    urls.map((url) => ({ url, name: sourceKind(url) === "bazos" ? "Bazoš" : sourceKind(url) === "sauto" ? "Sauto" : sourceKind(url) === "tipcars" ? "TipCars" : sourceKind(url) === "arval" ? "Arval" : sourceKind(url) === "sbazar" ? "Sbazar" : sourceKind(url) === "annonce" ? "Annonce" : new URL(url).hostname.replace(/^www\./, ""), kind: sourceKind(url), active: true,
      // Every row carries the same keys: a status on only some rows made the bulk write blank the others' last status.
    })),
    { onConflict: "url" },
  );
  fail("sources upsert", upsert.error);
  const all = await db.from("aggregator_sources").select("id, url, kind, active, last_run_at, crawl_offset").order("last_run_at", { ascending: true, nullsFirst: true });
  fail("sources read", all.error);
  const removed = (all.data ?? []).filter((row) => row.active && !urls.includes(row.url)).map((row) => row.id);
  if (removed.length) fail("sources deactivate", (await db.from("aggregator_sources").update({ active: false }).in("id", removed)).error);

  const crawlable = (all.data ?? []).filter((row) => urls.includes(row.url) && ready(row.kind));
  if (!crawlable.length) return { source: null, status: "Žádný zdroj připravený k načítání" };
  const now = Date.now();
  const source = pickCrawlSource(crawlable, lane, intervalHours, now);
  if (!source && lane === "sauto") return { source: null, status: "Sauto není mezi aktivními zdroji" };
  if (!source) {
    // A quiet hour is used to copy TipCars photos that are still waiting in the queue.
    const tipcars = crawlable.find((row) => row.kind === "tipcars");
    const photos = tipcars ? await storeTipcarsPhotos(db, tipcars.id, exportCode, PHOTOS_PER_IDLE_RUN) : 0;
    const status = `Další načítání po ${intervalHours} hodinách od posledního běhu zdroje${photos ? `; uloženo ${photos} fotografií TipCars` : ""}`;
    const idle = await db.from("aggregator_runs").insert({ outcome: "idle", started_at: startedAt, duration_ms: Date.now() - Date.parse(startedAt), message: status });
    if (idle.error) console.error("aggregator run log failed", idle.error.message);
    return { source: null, status };
  }
  // The same call stamps the source and appends the run to the history, so logging costs no extra request.
  const finish = async (status: string, run: RunLog = { outcome: "failed" }) => {
    fail("source status", await logRun(db, source.id, status, true, startedAt, { ...run, mode: source.kind === "sauto" ? "sauto" : "scheduled" }));
    return { source: source.url, status };
  };
  if (source.kind === "tipcars") {
    try { return await finish(await runTipcars(db, source.id, exportCode), { outcome: "ok" }); }
    catch (error) {
      if (error instanceof TipcarsExportError) return finish(`XML-export TipCars požadavek odmítl (chyba ${error.code}); ověřte registrační kód a domluvené časy stahování`);
      console.error("aggregator TipCars run failed", error instanceof Error ? error.message : "");
      await finish("Načtení se nezdařilo, zkusíme to při dalším běhu");
      throw error;
    }
  }
  if (!["bazos", "sauto", "arval", "sbazar", "annonce"].includes(source.kind)) return finish("Tento web zatím neumíme načítat");

  try {
    const host = new URL(source.url).hostname;
    const currentYear = new Date().getUTCFullYear();
    const rows = new Map<string, ParsedListing>();
    let nextOffset: number | null = null;
    let sautoProgress = "";
    let sautoRun: Pick<RunLog, "requests" | "failed_pages" | "next_position"> = {};
    let crawledTargets: string[] = [];
    if (source.kind === "sauto") {
      const result = await readBatch(source.crawl_offset, sautoPages, currentYear, host);
      if (!result.rows.length && result.failures) return finish("Zdroj neodpověděl nebo výpis neobsahuje rozpoznané vozy, zkusíme to při dalším běhu", { outcome: "failed", requests: result.requests, failed_pages: result.failures, crawl_offset: source.crawl_offset });
      for (const row of result.rows) rows.set(row.external_id, row);
      nextOffset = result.cursor;
      const next = sautoSmartPlan(nextOffset);
      sautoRun = { requests: result.requests, failed_pages: result.failures, next_position: `${next.band.brand ?? "všechny značky"} ${next.band.from ?? 0}–${next.band.to ?? "bez stropu"} Kč, posun ${next.offset}` };
      sautoProgress = `; Sauto ${result.coveragePages} postupných stránek, pokračování ${next.band.brand ?? "všechny značky"} ${next.band.from ?? 0}–${next.band.to ?? "bez stropu"} Kč, posun ${next.offset}${result.failures ? "; neúspěšná stránka čeká na opakování" : ""}`;
    } else if (source.kind === "annonce") {
      const start = Math.max(2, source.crawl_offset);
      const numbers = [1, start, start + 1, start + 2];
      const pages = await Promise.all(numbers.map(async (number) => {
        try { return parseAnnonceListings(await fetchSourcePage(annoncePageUrl(number), "www.annonce.cz"), currentYear); }
        catch { return null; }
      }));
      for (const row of pages.flatMap((page) => page?.rows ?? [])) rows.set(row.external_id, row);
      nextOffset = nextAnnoncePage(start, pages.slice(1));
      if (!rows.size) return finish("Annonce nevrátila rozpoznané nabídky osobních aut, zkusíme to při dalším běhu");
    } else if (source.kind === "sbazar") {
      const offset = Math.max(8, source.crawl_offset);
      const [fresh, background] = await Promise.all([0, offset].map(async (start) => parseSbazarListings(JSON.parse(await fetchSourcePage(sbazarPageUrl(host, start, start === 0 ? 8 : 16), host, true)), host)));
      // Eight fresh ads and sixteen rotating ads, at most 24 details + 2 list requests + 30 rechecks.
      const selected = new Map([...(fresh?.candidates ?? []), ...(background?.candidates ?? [])].map((row) => [row.id, row]));
      let detailFailed = false;
      for (const batchStart of [0, 6, 12, 18]) {
        const batch = [...selected.values()].slice(batchStart, batchStart + 6);
        const parsed = await Promise.all(batch.map(async (candidate) => {
          try { return parseSbazarDetail(JSON.parse(await fetchSourcePage(`https://${host}/api/v1/items/${candidate.id}`, host, true)), candidate.url, currentYear); }
          catch { detailFailed = true; return null; }
        }));
        for (const row of parsed) if (row) rows.set(row.external_id, row);
      }
      nextOffset = detailFailed ? source.crawl_offset : nextSbazarCursor(offset, background?.count ?? 0, background?.total ?? 0);
      if (!rows.size) {
        if (!detailFailed) fail("source cursor", (await db.from("aggregator_sources").update({ crawl_offset: nextOffset }).eq("id", source.id)).error);
        return finish("Sbazar nevrátil rozpoznané detaily vozů, zkusíme to při dalším běhu");
      }
    } else if (source.kind === "arval") {
      const numbers = arvalPages(source.crawl_offset);
      const pages = await Promise.all(numbers.map(async (number) => {
        const url = number > 1 ? `${source.url}?pg=${number}` : source.url;
        try { return parseArvalListings(await fetchSourcePage(url, host), url, currentYear); }
        catch (error) { console.error("aggregator Arval page failed", number, error); return null; }
      }));
      for (const row of pages.flatMap((page) => page?.rows ?? [])) rows.set(row.external_id, row);
      nextOffset = nextArvalPage(source.crawl_offset, pages);
      if (pages.every((page) => page === null)) {
        // A start page past the end of a shortened list must not be asked for again.
        fail("source cursor", (await db.from("aggregator_sources").update({ crawl_offset: nextOffset }).eq("id", source.id)).error);
        return finish("Zdroj neodpověděl, zkusíme to při dalším běhu");
      }
      if (!rows.size) return finish("Výpis Arval neobsahuje rozpoznané vozy, ověřte zdroj");
    } else {
      let targets = await db.from("aggregator_targets").select("id, url, brand").eq("source_id", source.id).order("last_crawled_at", { ascending: true, nullsFirst: true }).limit(TARGETS_PER_RUN);
      fail("targets read", targets.error);
      if (!targets.data?.length) {
        const html = await fetchSourcePage(source.url, host);
        const found = new URL(source.url).pathname === "/"
          ? parseBazosCategories(html, source.url)
          : [{ url: source.url, brand: clean(parseHTML(html).document.querySelector("h1.nadpiskategorie")?.textContent) || null }];
        if (!found.length) return finish("Na adrese nebyly nalezeny rubriky s vozy");
        fail("targets insert", (await db.from("aggregator_targets").upsert(found.map((target) => ({ ...target, source_id: source.id })), { onConflict: "url" })).error);
        targets = await db.from("aggregator_targets").select("id, url, brand").eq("source_id", source.id).order("last_crawled_at", { ascending: true, nullsFirst: true }).limit(TARGETS_PER_RUN);
        fail("targets read", targets.error);
      }

      const pages = (targets.data ?? []).flatMap((target) => Array.from({ length: PAGES_PER_TARGET }, (_, index) => ({ target, url: index ? `${target.url}${index * 40}/` : target.url })));
      const parsed = await Promise.all(pages.map(async ({ target, url }) => {
        try { return parseBazosListings(await fetchSourcePage(url, host), url, target.brand, currentYear); }
        catch (error) { console.error("aggregator page failed", url, error); return null; }
      }));
      for (const row of parsed.flatMap((page) => page ?? [])) rows.set(row.external_id, row);
      if (parsed.every((page) => page === null)) return finish("Zdroj neodpověděl, zkusíme to při dalším běhu");
      crawledTargets = (targets.data ?? []).map((target) => target.id);
    }

    const ingest = await db.rpc("aggregator_ingest", { p_source_id: source.id, p_rows: [...rows.values()] });
    fail("ingest", ingest.error);
    if (crawledTargets.length) fail("targets update", (await db.from("aggregator_targets").update({ last_crawled_at: new Date().toISOString() }).in("id", crawledTargets)).error);
    if (nextOffset !== null) fail("source cursor", (await db.from("aggregator_sources").update({ crawl_offset: nextOffset }).eq("id", source.id)).error);

    const checks = source.kind === "sauto"
      ? { checked: 0, price_changes: 0, removed: 0, unclear: 0, requests: 0 }
      : await recheckSourceListings(db, source.id, host);

    return finish(`Načteno ${rows.size} inzerátů (${ingest.data ?? 0} nových), ověřeno ${checks.checked}, změn ceny při ověření ${checks.price_changes}, zmizelo ${checks.removed}, nejasných ${checks.unclear}${sautoProgress}`, {
      outcome: sautoRun.failed_pages ? "partial" : "ok", loaded: rows.size, added: ingest.data ?? 0, checked: checks.checked,
      price_changes: checks.price_changes, removed: checks.removed, unclear: checks.unclear, ...(nextOffset !== null ? { crawl_offset: nextOffset } : {}), ...sautoRun,
    });
  } catch (error) {
    console.error("aggregator run failed", error);
    await finish("Načtení se nezdařilo, zkusíme to při dalším běhu");
    throw error;
  }
}

/** Stores today's advertised prices per vehicle type; a failure only skips one refresh of the day's row. */
export async function snapshotTypePrices(db: Db): Promise<void> {
  const written = await db.rpc("aggregator_snapshot_types");
  if (written.error) console.error("aggregator type snapshot failed", written.error.message);
}

/** Read-only client for the public search; row access is limited by the database rules. */
export function publicDb(): Db {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(process.env["SUPABASE_URL"]!, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers });
    } },
  });
}

/** One bounded aggregate for the displayed cards; never load all peer ads into the Worker. */
export async function enrichListingPriceWarnings(db: Db, listings: AggregatorListing[]): Promise<AggregatorListing[]> {
  if (!listings.length) return listings;
  const byId = new Map<string, { medianPrice: number; peerCount: number }>();
  for (let offset = 0; offset < listings.length; offset += 27) {
    const slice = listings.slice(offset, offset + 27);
    const benchmarks = await db.rpc("aggregator_price_warning_benchmarks", { p_ids: slice.map((listing) => listing.id) });
    if (benchmarks.error) {
      console.error("aggregator price warning benchmark unavailable");
      continue;
    }
    for (const row of benchmarks.data ?? []) {
      byId.set(row.listing_id, { medianPrice: Number(row.median_price), peerCount: Number(row.peer_count) });
    }
  }
  return listings.map((listing) => {
    const warning = listingPriceWarning(listing, byId.get(listing.id));
    return warning ? { ...listing, price_warning: warning } : listing;
  });
}

const LISTING_COLUMNS = "id, url, title, snippet, image_url, brand, model, year, mileage_km, fuel, transmission, power_kw, price_czk, first_price_czk, price_checked_at, locality, posted_on, first_seen_at, removed_at, last_confirmed_at, removal_detected_at, status, aggregator_sources(name)";

export async function loadSmartRecommendationCandidates(
  db: Db,
  scope: { brand?: string; model?: string },
): Promise<RecommendationCandidate<AggregatorListing>[]> {
  const rpc = await db.rpc("aggregator_smart_recommendation_candidates", {
    ...(scope.brand ? { p_brand: scope.brand } : {}),
    ...(scope.model ? { p_model: scope.model } : {}),
  });
  if (rpc.error) throw new Error("Doporučené vozy se nepodařilo načíst.");
  const meta = rpc.data ?? [];
  const uniqueIds = [...new Set(meta.map((row) => row.listing_id))];
  if (!uniqueIds.length) return [];
  const listingsRes = await db.from("aggregator_listings").select(LISTING_COLUMNS).in("id", uniqueIds);
  if (listingsRes.error) throw new Error("Doporučené vozy se nepodařilo načíst.");
  const mapped = (listingsRes.data ?? []).map(({ aggregator_sources, ...row }): AggregatorListing => ({
    ...row,
    source_name: aggregator_sources?.name ?? "",
    price_history: [],
  }));
  const enriched = await enrichListingPriceWarnings(db, mapped);
  const byId = new Map(enriched.map((listing) => [listing.id, listing]));
  const candidates: RecommendationCandidate<AggregatorListing>[] = [];
  for (const row of meta) {
    const listing = byId.get(row.listing_id);
    if (!listing) continue;
    const bucket = (["under_market", "discounted", "value", "fallback"].includes(row.bucket) ? row.bucket : "fallback") as RecommendationBucket;
    candidates.push({
      listing,
      bucket,
      peerCount: Number(row.peer_count ?? 0),
      medianPrice: row.median_price != null ? Number(row.median_price) : null,
      medianKm: row.median_km != null ? Number(row.median_km) : null,
    });
  }
  return candidates;
}

/** Refreshes the stored daily "all cars" recommendations once per Prague calendar day. */
export async function refreshDailyRecommendations(db: Db, now = new Date(), force = false) {
  const dayKey = pragueDayKey(now);
  if (!force) {
    const existing = await db.from("aggregator_daily_recommendations")
      .select("listing_id, aggregator_listings!inner(status, removed_at, price_czk)")
      .eq("day_key", dayKey)
      .eq("scope_key", "all");
    const validCount = (existing.data ?? []).filter((row) => {
      const car = row.aggregator_listings;
      return car && car.status === "active" && !car.removed_at && car.price_czk != null && car.price_czk >= MIN_LISTING_PRICE_CZK;
    }).length;
    if (!existing.error && validCount >= 3) return { refreshed: false, dayKey, count: validCount };
  }
  const candidates = await loadSmartRecommendationCandidates(db, {});
  const selected = chooseRecommendations(candidates, { dayKey, diversifyBrands: true });
  const rows = selected.map((item, index) => ({ rank: index + 1, listing_id: item.listing.id, reason: item.reason }));
  const saved = await db.rpc("aggregator_save_daily_recommendations", {
    p_day_key: dayKey,
    p_scope_key: "all",
    p_rows: rows,
  });
  if (saved.error) throw new Error("Denní výběr doporučených vozů se nepodařilo uložit.");
  return { refreshed: true, dayKey, count: selected.length };
}
