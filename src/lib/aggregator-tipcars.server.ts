import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { extractVehicleFacts } from "./aggregator";
import type { ParsedListing } from "./aggregator.server";
import { decodeCp1250 } from "./cp1250";

// Official TipCars XML export (https://www.tipcars.com/xml_exportni_rozhrani/): its rules allow about two
// downloads a day, only of changed seller feeds, and photos must be served from our own storage.
export const TIPCARS_MIN_INTERVAL_HOURS = 12;
export const TIPCARS_LISTING_URL = "https://www.tipcars.com/";
const EXPORT_ORIGIN = "https://export.tipcars.com";
const FIRMS_PER_RUN = 60;
const FEEDS_PER_RUN = 3;
const PHOTOS_PER_FEED_RUN = 6;
export const PHOTOS_PER_IDLE_RUN = 18;
const MAX_FEED_BYTES = 8_000_000;
const MAX_PHOTO_BYTES = 1_500_000;
const PHOTO_BUCKET = "aggregator-photos";
const INACTIVE_STAMP = "2100-01-01 00:00:00";
const VAT = 1.21;

type Db = SupabaseClient<Database>;
export type TipcarsPhoto = { external_id: string; file_name: string; stamp: string };
export type TipcarsFirmFeed = { firm: string; error: string | null; rows: ParsedListing[]; photos: TipcarsPhoto[] };

/** The export answered with its own error document; the message never contains the registration code. */
export class TipcarsExportError extends Error {
  constructor(readonly code: string) { super(`TipCars export error ${code}`); }
}

export function tipcarsCode(value: string | undefined): string {
  const code = (value ?? "").trim();
  return /^[0-9A-Za-z]{3,32}$/.test(code) ? code : "";
}

const clean = (value: string) => value.replace(/\s+/g, " ").trim();
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decodeText = (raw: string) => clean(raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, name: string) => {
  if (name.startsWith("#")) {
    const point = name[1]?.toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
  }
  return ENTITIES[name.toLowerCase()] ?? all;
}));
const pattern = (name: string, flags = "") => new RegExp(`<${name}(\\s[^>]*)?>([\\s\\S]*?)</${name}\\s*>`, flags);
const blocks = (xml: string, name: string) => [...xml.matchAll(pattern(name, "g"))].map((match) => ({ attrs: match[1] ?? "", body: match[2] ?? "" }));
const tag = (xml: string, name: string) => decodeText(pattern(name).exec(xml)?.[2] ?? "");
const has = (xml: string, name: string) => pattern(name).test(xml);
const int = (value: string, min: number, max: number): number | null => {
  const number = /^\d{1,9}$/.test(value) ? Number(value) : NaN;
  return number >= min && number <= max ? number : null;
};
const firmCode = (value: string) => /^[0-9A-Za-z]{1,12}$/.test(value) ? value : null;

export function decodeTipcarsXml(bytes: Uint8Array): string {
  const head = new TextDecoder().decode(bytes.subarray(0, 120));
  return /encoding=["']utf-?8["']/i.test(head) ? new TextDecoder().decode(bytes) : decodeCp1250(bytes);
}

function assertNoExportError(xml: string): void {
  const code = tag(xml, "chyba_kod");
  if (code || (!/<firma[\s>]/.test(xml) && has(xml, "chyba"))) throw new TipcarsExportError(/^\d{1,4}$/.test(code) ? code : "?");
}

/** Sellers who allowed this client to download their ads (request T=POV). */
export function parseTipcarsFirms(xml: string): string[] {
  assertNoExportError(xml);
  return [...new Set(blocks(xml, "firma").map((firm) => firmCode(tag(firm.body, "licence"))).filter((code): code is string => code !== null))];
}

/** Time of each seller's last feed change; null when the export refused that seller. */
export function parseTipcarsTimes(xml: string): Map<string, string | null> {
  assertNoExportError(xml);
  const times = new Map<string, string | null>();
  for (const firm of blocks(xml, "firma")) {
    const code = firmCode(tag(firm.body, "client"));
    const time = tag(firm.body, "cas");
    if (code) times.set(code, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time) ? time : null);
  }
  return times;
}

const FUEL_BY_CODE: Record<string, ParsedListing["fuel"]> = { A: "benzín", B: "diesel", E: "elektro", F: "hybrid", K: "hybrid", C: "plyn", H: "plyn", J: "plyn" };

function price(car: string): number | null {
  const suffix = has(car, "price_end_2") ? "_2" : "";
  // A non-zero instalment means the amount is only a leasing down payment, not the car's price.
  if (!["", "0"].includes(tag(car, `payment${suffix}`))) return null;
  const amount = int(tag(car, `price_end${suffix}`), 1, 100_000_000);
  if (amount === null) return null;
  const total = tag(car, `vat${suffix}`) === "0" ? Math.round(amount * VAT) : amount;
  return total >= 5_000 && total <= 50_000_000 ? total : null;
}

/** Used passenger cars only; seller name, contacts, VIN and internal notes are never read into a row. */
export function parseTipcarsFeed(xml: string, currentYear: number): { complete: boolean; firms: TipcarsFirmFeed[] } {
  assertNoExportError(xml);
  const firms: TipcarsFirmFeed[] = [];
  for (const { body } of blocks(xml, "firma")) {
    const info = pattern("firma_udaje").exec(body)?.[2] ?? "";
    const firm = firmCode(tag(info, "client"));
    if (!firm) continue;
    const feed: TipcarsFirmFeed = { firm, error: has(info, "chyba") ? tag(info, "chyba") || "chyba" : has(body, "cars") || /<cars\s*\/>/.test(body) ? null : "chybí seznam vozidel", rows: [], photos: [] };
    firms.push(feed);
    if (feed.error) continue;
    const locality = tag(info, "obec").slice(0, 80) || null;
    const postalCode = tag(info, "psc").slice(0, 10) || null;
    for (const { body: car } of blocks(body, "car")) {
      const id = tag(car, "custom_car_id");
      const postedOn = tag(car, "date_in");
      const hidden = tag(car, "neverejny").toUpperCase();
      if (!/^[0-9A-Za-z]{1,16}$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(postedOn)) continue;
      if (tag(car, "kind_klic") !== "A" || tag(car, "kategorie_klic") !== "O") continue;
      if (hidden.includes("B") || (hidden.includes("X") && hidden.includes("A"))) continue;
      const brand = tag(car, "manufacturer_text").slice(0, 40) || null;
      const model = tag(car, "model_text").slice(0, 40);
      const type = tag(car, "type_info");
      const title = clean(`${brand ?? ""} ${model} ${type}`).slice(0, 200);
      if (!title) continue;
      const equipment = blocks(car, "equipment_text").map((item) => decodeText(item.body)).join(" ");
      const facts = extractVehicleFacts(brand, title, `${tag(car, "note")} ${equipment}`, currentYear);
      const externalId = `${firm}-${id}-${postedOn.replaceAll("-", "")}`;
      const mileage = int(tag(car, "tachometr"), 1, 2_000_000);
      const unit = tag(car, "tachometr_unit_klic");
      const power = int(tag(car, "engine_power"), 1, 2_000);
      feed.rows.push({
        external_id: externalId, url: TIPCARS_LISTING_URL, title,
        snippet: [type, tag(car, "body_text"), tag(car, "color_text"), tag(car, "condition_text")].filter((part) => part && part !== "neuvedeno").join(", ").slice(0, 600),
        image_url: null, brand, model: model || facts.model,
        year: int(tag(car, "made_date").slice(0, 4), 1900, currentYear + 1),
        mileage_km: mileage === null ? null : unit === "A" ? mileage : unit === "B" ? Math.round(mileage * 1.609344) : null,
        fuel: FUEL_BY_CODE[tag(car, "fuel_klic")] ?? facts.fuel, transmission: facts.transmission,
        power_kw: power === null ? facts.power_kw : tag(car, "engine_power_klic") === "B" ? Math.round(power * 0.7355) : power,
        price_czk: price(car), locality, postal_code: postalCode, posted_on: postedOn,
      });
      const photos = blocks(car, "photo").map((photo) => ({ file_name: tag(photo.body, "nazev"), main: tag(photo.body, "main") === "1", stamp: /datum="([^"]*)"/.exec(photo.attrs)?.[1] ?? "" }))
        .filter((photo) => /^[\w-]{1,60}\.(?:jpe?g|png)$/i.test(photo.file_name));
      const photo = photos.find((item) => item.main) ?? photos[0];
      if (photo) feed.photos.push({ external_id: externalId, file_name: photo.file_name, stamp: photo.stamp.slice(0, 19) });
    }
  }
  return { complete: /<\/ebm\s*>\s*$/.test(xml), firms };
}

async function fetchExport(script: string, params: Record<string, string>, maxBytes: number): Promise<Uint8Array> {
  // The address carries the registration code, so it is never logged or put into an error.
  const response = await fetch(`${EXPORT_ORIGIN}/${script}?${new URLSearchParams(params)}`, { redirect: "manual", signal: AbortSignal.timeout(25_000), headers: { "User-Agent": "kontrolyaut.cz srovnavac (XML-export)" } });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`TipCars export answered ${response.status}`);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxBytes) throw new Error("TipCars export answer too large");
      chunks.push(chunk.value);
    }
  } finally { await reader.cancel(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

function fail(step: string, error: { message: string } | null): void {
  if (error) throw new Error(`${step}: ${error.message}`);
}

function imageType(bytes: Uint8Array): "image/jpeg" | "image/png" | null {
  return bytes[0] === 0xff && bytes[1] === 0xd8 ? "image/jpeg" : bytes[0] === 0x89 && bytes[1] === 0x50 ? "image/png" : null;
}

/** Copies queued main photos into our storage; a refused photo is retried three times, never in a loop. */
export async function storeTipcarsPhotos(db: Db, sourceId: string, code: string, limit: number): Promise<number> {
  const queue = await db.from("aggregator_photos").select("external_id, file_name, stamp, attempts").eq("source_id", sourceId).eq("pending", true).order("updated_at", { ascending: true }).limit(limit);
  fail("photos read", queue.error);
  let stored = 0;
  for (let start = 0; start < (queue.data ?? []).length; start += 3) {
    await Promise.all((queue.data ?? []).slice(start, start + 3).map(async (photo) => {
      try {
        const bytes = await fetchExport("foto.php", { R: code, F: photo.file_name }, MAX_PHOTO_BYTES);
        const type = imageType(bytes);
        if (!type) throw new Error("not an image");
        const name = `${photo.external_id}.${type === "image/png" ? "png" : "jpg"}`;
        fail("photo upload", (await db.storage.from(PHOTO_BUCKET).upload(`tipcars/${name}`, bytes, { contentType: type, upsert: true })).error);
        // The bucket is private; the app's own photo address serves the stored copy.
        const url = `/api/aggregator-photo/${name}?v=${photo.stamp.replace(/\D/g, "") || "1"}`;
        fail("photo save", (await db.rpc("aggregator_photo_stored", { p_source_id: sourceId, p_external_id: photo.external_id, p_url: url })).error);
        stored += 1;
      } catch (error) {
        console.error("aggregator TipCars photo failed", photo.external_id, error instanceof Error ? error.message : "");
        const attempts = photo.attempts + 1;
        await db.from("aggregator_photos").update({ attempts, pending: attempts < 3, updated_at: new Date().toISOString() }).eq("source_id", sourceId).eq("external_id", photo.external_id);
      }
    }));
  }
  return stored;
}

const targetUrl = (firm: string) => `tipcars:firma:${firm}`;

export async function runTipcars(db: Db, sourceId: string, code: string): Promise<string> {
  const permitted = parseTipcarsFirms(decodeTipcarsXml(await fetchExport("inzerce_xml_firmy.php", { R: code, T: "POV" }, MAX_FEED_BYTES))).slice(0, 2_000);
  if (!permitted.length) return "Přístup k XML-exportu TipCars funguje, ale žádný prodejce zatím nepovolil stahování své inzerce";
  for (let start = 0; start < permitted.length; start += 500) {
    fail("sellers save", (await db.from("aggregator_targets").upsert(permitted.slice(start, start + 500).map((firm) => ({ source_id: sourceId, url: targetUrl(firm) })), { onConflict: "url", ignoreDuplicates: true })).error);
  }
  const targets = await db.from("aggregator_targets").select("id, url, feed_stamp").eq("source_id", sourceId).order("last_crawled_at", { ascending: true, nullsFirst: true }).limit(300);
  fail("sellers read", targets.error);
  const allowed = new Set(permitted.map(targetUrl));
  const withdrawn = (targets.data ?? []).filter((target) => !allowed.has(target.url)).map((target) => target.id);
  if (withdrawn.length) fail("sellers remove", (await db.from("aggregator_targets").delete().in("id", withdrawn)).error);
  const batch = (targets.data ?? []).filter((target) => allowed.has(target.url)).slice(0, FIRMS_PER_RUN).map((target) => ({ ...target, firm: target.url.slice(targetUrl("").length) }));
  if (!batch.length) return "Žádný prodejce TipCars není na řadě";

  const times = parseTipcarsTimes(decodeTipcarsXml(await fetchExport("inzerce_xml_cas.php", { R: code, F: batch.map((target) => target.firm).join(";") }, MAX_FEED_BYTES)));
  const unchanged = batch.filter((target) => times.get(target.firm) != null && times.get(target.firm) === target.feed_stamp);
  const changed = batch.filter((target) => times.get(target.firm) != null && times.get(target.firm) !== target.feed_stamp).slice(0, FEEDS_PER_RUN);
  const refused = batch.filter((target) => times.get(target.firm) == null);
  if (unchanged.length) fail("feeds confirm", (await db.rpc("aggregator_confirm_feeds", { p_source_id: sourceId, p_prefixes: unchanged.map((target) => `${target.firm}-`) })).error);
  const seen = [...unchanged, ...refused].map((target) => target.id);
  if (seen.length) fail("sellers update", (await db.from("aggregator_targets").update({ last_crawled_at: new Date().toISOString() }).in("id", seen)).error);

  const currentYear = new Date().getUTCFullYear();
  let listings = 0;
  let added = 0;
  let gone = 0;
  let failed = 0;
  for (const target of changed) {
    const stamp = times.get(target.firm) ?? "";
    try {
      let present: string[] = [];
      // TipCars reports this fixed time for a seller that currently publishes no ads at all.
      if (stamp !== INACTIVE_STAMP) {
        const parsed = parseTipcarsFeed(decodeTipcarsXml(await fetchExport("inzerce_xml.php", { R: code, F: target.firm, V: "N" }, MAX_FEED_BYTES)), currentYear);
        const feed = parsed.firms.find((item) => item.firm === target.firm);
        if (!parsed.complete || !feed || feed.error) throw new Error("incomplete seller feed");
        for (let start = 0; start < feed.rows.length; start += 200) {
          const ingest = await db.rpc("aggregator_ingest", { p_source_id: sourceId, p_rows: feed.rows.slice(start, start + 200) });
          fail("ingest", ingest.error);
          added += ingest.data ?? 0;
        }
        if (feed.photos.length) fail("photos queue", (await db.rpc("aggregator_queue_photos", { p_source_id: sourceId, p_rows: feed.photos })).error);
        present = feed.rows.map((row) => row.external_id);
        listings += present.length;
      }
      const closed = await db.rpc("aggregator_close_feed", { p_source_id: sourceId, p_prefix: `${target.firm}-`, p_present: present });
      fail("feed close", closed.error);
      gone += closed.data ?? 0;
      fail("seller update", (await db.from("aggregator_targets").update({ last_crawled_at: new Date().toISOString(), feed_stamp: stamp }).eq("id", target.id)).error);
    } catch (error) {
      if (error instanceof TipcarsExportError) throw error;
      failed += 1;
      console.error("aggregator TipCars seller failed", target.firm, error instanceof Error ? error.message : "");
      // An unclear answer only moves the seller to the back of the queue; its ads stay as they are.
      await db.from("aggregator_targets").update({ last_crawled_at: new Date().toISOString() }).eq("id", target.id);
    }
  }
  const photos = await storeTipcarsPhotos(db, sourceId, code, PHOTOS_PER_FEED_RUN);
  return `Zkontrolováno ${batch.length} prodejců, staženo ${changed.length - failed} změněných nabídek: ${listings} inzerátů (${added} nových), zmizelo ${gone}, uloženo ${photos} fotografií${failed ? `, ${failed} nabídek se nepodařilo načíst` : ""}${refused.length ? `, ${refused.length} prodejců export odmítl` : ""}`;
}
