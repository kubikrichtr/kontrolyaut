import { parseHTML } from "linkedom";
import { LISTING_TEXT_MAX, LISTING_TEXT_MIN, normalizeListingText } from "./listing-analysis";
import { ListingImportError, normalizeListingUrl } from "./listing-import";

const MAX_HTML_BYTES = 2_000_000;
const FAILURE_MESSAGE = "Inzerát se nepodařilo načíst. Web může blokovat automatické načítání nebo vyžadovat JavaScript. Zkopírujte prosím text inzerátu ručně.";

function scalar(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value).slice(0, 2000);
  if (value && typeof value === "object" && "name" in value) return scalar(value.name);
  return "";
}

export function parseListingHtml(html: string): string {
  const { document } = parseHTML(html);
  const structured: string[] = [];
  const visit = (value: unknown, depth = 0) => {
    if (depth > 12 || !value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach((item) => visit(item, depth + 1)); return; }
    const record = value as Record<string, unknown>;
    const types = [record["@type"]].flat().map(String);
    if (types.some((type) => /^(Car|Vehicle|Product|IndividualProduct)$/i.test(type))) {
      for (const [key, label] of Object.entries({ name: "Vůz", description: "Popis", brand: "Značka", model: "Model", vehicleModelDate: "Modelový rok", productionDate: "Datum výroby", mileageFromOdometer: "Nájezd", vehicleIdentificationNumber: "VIN", fuelType: "Palivo", vehicleTransmission: "Převodovka", vehicleEngine: "Motor", vehicleConfiguration: "Výbava", color: "Barva", itemCondition: "Stav" })) {
        const raw = record[key];
        const text = raw && typeof raw === "object" && "value" in raw ? `${scalar(raw.value)} ${"unitText" in raw ? scalar(raw.unitText) : ""}`.trim() : scalar(raw);
        if (text) structured.push(`${label}: ${text}`);
      }
      for (const offer of [record["offers"]].flat()) {
        if (!offer || typeof offer !== "object") continue;
        if ("price" in offer) structured.push(`Cena: ${scalar(offer.price)} ${"priceCurrency" in offer ? scalar(offer.priceCurrency) : ""}`.trim());
      }
      return; // Do not mix recommendations nested inside this listing into its facts.
    }
    for (const [key, child] of Object.entries(record)) {
      if (!/itemListElement|related|recommend/i.test(key)) visit(child, depth + 1);
    }
  };
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try { const data: unknown = JSON.parse(script.textContent ?? ""); visit(data); } catch { /* Malformed site metadata is ignored. */ }
  }

  const title = document.querySelector("h1")?.textContent || document.querySelector('meta[property="og:title"]')?.getAttribute("content") || document.title;
  const description = document.querySelector('meta[name="description"]')?.getAttribute("content") || document.querySelector('meta[property="og:description"]')?.getAttribute("content") || "";
  for (const node of document.querySelectorAll("script, style, noscript, nav, footer, header, aside, form, iframe, [hidden], [aria-hidden='true'], [class*='cookie'], [id*='cookie'], [class*='recommend'], [class*='related']")) node.remove();
  const root = document.querySelector('.popisdetail, [itemtype*="Vehicle"], [itemtype*="Car"], #inzerat, main, article, [role="main"]') || document.body;
  if (root) {
    for (const element of root.querySelectorAll("p, div, section, li, tr, h1, h2, h3, br, dt, dd")) {
      element.appendChild(document.createTextNode("\n"));
    }
  }
  const visible = normalizeListingText(root?.textContent ?? "");
  const text = normalizeListingText([...new Set([title?.trim() || "", description.trim(), ...structured, visible].filter(Boolean))].join("\n\n"));
  // Metadata alone must not pass as a successfully fetched listing.
  if (visible.length < LISTING_TEXT_MIN && structured.join("\n").length < LISTING_TEXT_MIN) throw new ListingImportError(FAILURE_MESSAGE);
  if (!structured.length && /captcha|access denied|verify you are human|checking your browser|přístup odepřen|ověřte.*člověk/i.test(text)) throw new ListingImportError(FAILURE_MESSAGE);
  if (!/(škoda|skoda|volkswagen|audi|bmw|toyota|ford|mercedes|renault|peugeot|hyundai|kia|volvo|seat|opel|fiat|citro[eë]n|dacia|porsche|tesla|mazda|honda|nissan|suzuki|mitsubishi|chevrolet|lexus|land rover|jaguar|km|VIN|nájezd|palivo|mileage|vehicle)/i.test(text)) throw new ListingImportError("Na odkazu nebyly rozpoznány údaje o vozu. Vložte prosím přímo detail inzerátu nebo jeho text.");
  // Do not silently discard the end of a long listing.
  if (text.length > LISTING_TEXT_MAX) throw new ListingImportError("Stránka obsahuje příliš mnoho textu. Zkopírujte prosím pouze konkrétní inzerát do pole Text inzerátu.");
  return text;
}

async function fetchListingBody(inputUrl: string, format: "html" | "json"): Promise<string> {
  let url = normalizeListingUrl(inputUrl);
  const signal = AbortSignal.timeout(20_000);
  for (let redirects = 0; redirects <= 4; redirects++) {
    const response = await fetch(url, { redirect: "manual", signal, headers: { Accept: format === "json" ? "application/json" : "text/html,application/xhtml+xml", "Accept-Language": "cs-CZ,cs;q=0.9,en;q=0.5" } });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (!location) throw new ListingImportError(FAILURE_MESSAGE);
      url = normalizeListingUrl(new URL(location, url).href);
      continue;
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (!response.ok || !(format === "json" ? /application\/json/i : /text\/html|application\/xhtml\+xml/i).test(contentType)) {
      await response.body?.cancel();
      throw new ListingImportError(FAILURE_MESSAGE);
    }
    const reader = response.body?.getReader();
    if (!reader) throw new ListingImportError(FAILURE_MESSAGE);
    const decoder = new TextDecoder();
    let html = "";
    let bytes = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > MAX_HTML_BYTES) throw new ListingImportError(FAILURE_MESSAGE);
        html += decoder.decode(chunk.value, { stream: true });
      }
      html += decoder.decode();
    } finally { await reader.cancel(); }
    return html;
  }
  throw new ListingImportError(FAILURE_MESSAGE);
}

export function parseSautoItem(payload: unknown, expectedId: string): string {
  if (!payload || typeof payload !== "object" || !("result" in payload)) throw new ListingImportError(FAILURE_MESSAGE);
  const item = payload.result;
  if (!item || typeof item !== "object" || Array.isArray(item)) throw new ListingImportError(FAILURE_MESSAGE);
  const record = item as Record<string, unknown>;
  if (String(record["id"]) !== expectedId || record["status"] !== "active" || !scalar(record["name"])) throw new ListingImportError(FAILURE_MESSAGE);
  const lines: string[] = [];
  const fields = {
    name: "Vůz", description: "Popis prodejce", manufacturer_cb: "Značka", model_cb: "Model",
    price: "Cena včetně DPH (Kč)", price_without_vat: "Cena bez DPH (Kč)", price_note: "Poznámka k ceně",
    tachometer: "Nájezd (km)", manufacturing_date: "Datum výroby", in_operation_date: "V provozu od",
    vin: "VIN", condition_cb: "Stav", country_of_origin_cb: "Země původu", stk_date: "STK",
    fuel_cb: "Palivo", engine_volume: "Objem motoru (ccm)", engine_power: "Výkon (kW)",
    gearbox_cb: "Převodovka", drive_cb: "Pohon", vehicle_body_cb: "Karoserie", color_cb: "Barva",
    doors: "Počet dveří", capacity: "Počet míst",
  };
  for (const [key, label] of Object.entries(fields)) {
    const raw = record[key];
    // Keep the full seller description, rather than scalar's metadata truncation.
    const value = key === "description" && typeof raw === "string" ? raw : scalar(raw);
    if (value) lines.push(`${label}: ${value}`);
  }
  const text = normalizeListingText(lines.join("\n"));
  if (text.length < LISTING_TEXT_MIN || text.length > LISTING_TEXT_MAX) throw new ListingImportError(FAILURE_MESSAGE);
  return text;
}

export async function fetchListingText(inputUrl: string): Promise<string> {
  const url = new URL(normalizeListingUrl(inputUrl));
  if (url.hostname === "sauto.cz" || url.hostname.endsWith(".sauto.cz")) {
    const match = /^\/osobni\/detail\/[^/]+\/[^/]+\/(\d+)\/?$/.exec(url.pathname);
    const id = match?.[1];
    if (!id) throw new ListingImportError("Vložte prosím přímo odkaz na detail osobního vozu na Sauto.");
    const body = await fetchListingBody(`https://www.sauto.cz/api/v1/items/${id}`, "json");
    let payload: unknown;
    try { payload = JSON.parse(body); } catch { throw new ListingImportError(FAILURE_MESSAGE); }
    return parseSautoItem(payload, id);
  }
  return parseListingHtml(await fetchListingBody(url.href, "html"));
}