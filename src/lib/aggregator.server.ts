import { parseHTML } from "linkedom";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { extractVehicleFacts, parsePriceCzk } from "./aggregator";
import { CARS_EU_ANON, CARS_EU_URL } from "./settings.server";

// One scheduled run stays well under the hosting limit on outgoing requests.
const TARGETS_PER_RUN = 3;
const PAGES_PER_TARGET = 2;
const RECHECKS_PER_RUN = 24;
const RECHECK_AFTER_HOURS = 20;
const MAX_HTML_BYTES = 2_000_000;
const DEFAULT_SOURCES = ["https://auto.bazos.cz/"];
const SETTINGS_KEY = "aggregator_sources";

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

export function sourceKind(url: string): "bazos" | "unsupported" {
  const host = new URL(url).hostname;
  return host === "auto.bazos.cz" ? "bazos" : "unsupported";
}

/** Splits the admin-entered list into valid HTTPS addresses; anything else is dropped. */
export function parseSourceList(raw: string | null | undefined): string[] {
  const urls = new Set<string>();
  for (const part of (raw ?? "").split(/[\s,;]+/)) {
    if (!part) continue;
    try {
      const url = new URL(part);
      if (url.protocol !== "https:" || url.username || url.password || url.port) continue;
      url.hash = "";
      url.search = "";
      if (!url.pathname.endsWith("/")) url.pathname += "/";
      urls.add(url.href);
    } catch { /* Not an address. */ }
  }
  return [...urls].slice(0, 20);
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

async function fetchSourcePage(url: string, host: string): Promise<string> {
  if (new URL(url).hostname !== host || !url.startsWith("https://")) throw new Error("Unexpected address");
  const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000), headers: { Accept: "text/html", "Accept-Language": "cs-CZ,cs;q=0.9", "User-Agent": "Mozilla/5.0 (compatible; kontrolyaut.cz srovnavac)" } });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`Source answered ${response.status}`);
  }
  const reader = response.body.getReader();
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

/** true = still published, false = withdrawn, null = could not tell. */
async function isListingPublished(url: string, host: string): Promise<boolean | null> {
  try {
    if (new URL(url).hostname !== host) return null;
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { Accept: "text/html", "User-Agent": "Mozilla/5.0 (compatible; kontrolyaut.cz srovnavac)" } });
    await response.body?.cancel();
    if (response.status === 410 || response.status === 404) return false;
    return response.status === 200 ? true : null;
  } catch { return null; }
}

async function readConfiguredSources(): Promise<string[]> {
  try {
    const response = await fetch(`${CARS_EU_URL}/rest/v1/ka_settings?select=value&key=eq.${SETTINGS_KEY}`, { headers: { apikey: CARS_EU_ANON, Authorization: `Bearer ${CARS_EU_ANON}` }, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) {
      console.error(`aggregator sources read failed [${response.status}]: ${await response.text()}`);
      return DEFAULT_SOURCES;
    }
    const rows = (await response.json()) as Array<{ value: string | null }>;
    const urls = parseSourceList(rows[0]?.value);
    return urls.length ? urls : DEFAULT_SOURCES;
  } catch (error) {
    console.error("aggregator sources read error", error);
    return DEFAULT_SOURCES;
  }
}

function fail(step: string, error: { message: string } | null): void {
  if (error) throw new Error(`${step}: ${error.message}`);
}

export async function runAggregator(db: Db): Promise<{ source: string | null; status: string }> {
  const urls = await readConfiguredSources();
  const upsert = await db.from("aggregator_sources").upsert(
    urls.map((url) => ({ url, name: sourceKind(url) === "bazos" ? "Bazoš" : new URL(url).hostname.replace(/^www\./, ""), kind: sourceKind(url), active: true })),
    { onConflict: "url" },
  );
  fail("sources upsert", upsert.error);
  const all = await db.from("aggregator_sources").select("id, url, kind, active, last_run_at").order("last_run_at", { ascending: true, nullsFirst: true });
  fail("sources read", all.error);
  const removed = (all.data ?? []).filter((row) => row.active && !urls.includes(row.url)).map((row) => row.id);
  if (removed.length) fail("sources deactivate", (await db.from("aggregator_sources").update({ active: false }).in("id", removed)).error);

  const source = (all.data ?? []).find((row) => urls.includes(row.url));
  if (!source) return { source: null, status: "Žádný zdroj" };
  const finish = async (status: string) => {
    fail("source status", (await db.from("aggregator_sources").update({ last_run_at: new Date().toISOString(), last_status: status }).eq("id", source.id)).error);
    return { source: source.url, status };
  };
  if (source.kind !== "bazos") return finish("Tento web zatím neumíme načítat");

  try {
    const host = new URL(source.url).hostname;
    const currentYear = new Date().getUTCFullYear();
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
    const rows = new Map<string, ParsedListing>();
    for (const row of parsed.flatMap((page) => page ?? [])) rows.set(row.external_id, row);
    if (parsed.every((page) => page === null)) return finish("Zdroj neodpověděl, zkusíme to při dalším běhu");

    const ingest = await db.rpc("aggregator_ingest", { p_source_id: source.id, p_rows: [...rows.values()] });
    fail("ingest", ingest.error);
    fail("targets update", (await db.from("aggregator_targets").update({ last_crawled_at: new Date().toISOString() }).in("id", (targets.data ?? []).map((target) => target.id))).error);

    const due = await db.from("aggregator_listings").select("id, url").eq("source_id", source.id).eq("status", "active")
      .lt("last_checked_at", new Date(Date.now() - RECHECK_AFTER_HOURS * 3_600_000).toISOString()).order("last_checked_at", { ascending: true }).limit(RECHECKS_PER_RUN);
    fail("recheck read", due.error);
    const alive: string[] = [];
    const gone: string[] = [];
    // The host allows only a handful of requests in flight at once.
    for (let start = 0; start < (due.data ?? []).length; start += 6) {
      const batch = (due.data ?? []).slice(start, start + 6);
      const states = await Promise.all(batch.map((listing) => isListingPublished(listing.url, host)));
      batch.forEach((listing, index) => { if (states[index] === true) alive.push(listing.id); else if (states[index] === false) gone.push(listing.id); });
    }
    if (alive.length || gone.length) fail("recheck write", (await db.rpc("aggregator_mark_checked", { p_alive: alive, p_gone: gone })).error);

    return finish(`Načteno ${rows.size} inzerátů (${ingest.data ?? 0} nových), ověřeno ${alive.length + gone.length}, staženo ${gone.length}`);
  } catch (error) {
    console.error("aggregator run failed", error);
    await finish("Načtení se nezdařilo, zkusíme to při dalším běhu");
    throw error;
  }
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
