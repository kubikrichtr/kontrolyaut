import { afterEach, describe, expect, it, vi } from "vitest";
import { ANNONCE_SOURCE, annoncePageUrl, nextAnnoncePage, canCrawlSource, checkListing, parseAnnonceCheck, parseAnnonceListings, parseSourceList, sourceKind } from "./aggregator.server";

afterEach(() => vi.unstubAllGlobals());
const url = "https://www.annonce.cz/inzerat/skoda-octavia-kombi-2-90273891-wtsebz.html";
const card = `<form class="rows"><div class="box ext-item"><h2><a href="${url}">Škoda Octavia</a></h2>
<div class="request-type">Nabídka</div><div class="ad-date">16. 12. 2026</div>
<table class="attrs"><tr><th data-name-id="manufacturer">Značka:</th><td>Škoda</td></tr><tr><th data-name-id="model">Model:</th><td>Octavia</td></tr>
<tr><th data-name-id="year">Rok:</th><td>2016</td></tr><tr><th data-name-id="mileage">Najeto:</th><td>299000 km</td></tr></table>
<strong class="mini-sticker">149 000 Kč</strong><a class="thumbnail"><img src="https://static.annonce.cz/attachment/473/434/356/780406047_780406049.jpg"></a>
<p class="ad-desc">2.0 TDI 110 kW, manuální převodovka, Climatronic. Josef Prodejce, tel: 774241687, VIN: TMBJJ9NUXN5056099.</p></div></form><a class="next-queue-page">Další</a>`;
const detail = `<link rel="canonical" href="${url}"><h1>Škoda Octavia</h1><tr class="price-row"><td>149 000 Kč</td></tr><strong class="mini-sticker">999 000 Kč</strong>`;

describe("Annonce – osobní auta", () => {
  it("pozná jen povoleného hostitele a sjednotí zadanou adresu bez fragmentu", () => {
    expect(sourceKind(ANNONCE_SOURCE)).toBe("annonce");
    expect(sourceKind("https://www.annonce.cz.evil.test/")).toBe("unsupported");
    expect(canCrawlSource("annonce")).toBe(true);
    expect(parseSourceList(`${ANNONCE_SOURCE}#auto-moto https://annonce.cz/`)).toEqual([ANNONCE_SOURCE]);
    expect(annoncePageUrl(1)).toBe("https://www.annonce.cz/osobni-auta.html");
    expect(annoncePageUrl(4)).toBe("https://www.annonce.cz/osobni-auta$18.html?page=4");
  });
  it("přenese cenu, rok, nájezd a fotku bez kontaktů či VIN", () => {
    const result = parseAnnonceListings(card, 2026);
    expect(result.hasNext).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ external_id: "90273891", url, brand: "Škoda", model: "Octavia", price_czk: 149000, year: 2016, mileage_km: 299000, power_kw: 110, posted_on: "2026-12-16", image_url: "https://static.annonce.cz/attachment/473/434/356/780406047_780406049.jpg" });
    expect(result.rows[0]?.transmission).toBe("manuál");
    expect(JSON.stringify(result)).not.toMatch(/Josef|774241687|TMBJJ/);
  });
  it("pokračuje starší nabídkou bez přeskočení chyby a po konci začíná od druhé stránky", () => {
    expect(nextAnnoncePage(2, [{ hasNext: true }, { hasNext: true }, { hasNext: true }])).toBe(5);
    expect(nextAnnoncePage(5, [{ hasNext: true }, null, { hasNext: true }])).toBe(6);
    expect(nextAnnoncePage(5, [{ hasNext: false }])).toBe(2);
  });
  it("vyloučí poptávky a cizí odkazy, chybějící cenu ani nájezd nevymyslí", () => {
    expect(parseAnnonceListings(card.replace("Nabídka", "Poptávka"), 2026).rows).toHaveLength(0);
    expect(parseAnnonceListings(card.replace(url, url.replace("www.annonce.cz", "evil.test")), 2026).rows).toHaveLength(0);
    expect(parseAnnonceListings(card.replace("149 000 Kč", "Cena dohodou").replace("299000 km", ""), 2026).rows[0]).toMatchObject({ price_czk: null, mileage_km: null });
  });
  it("čte cenu daného vozu, ne souvisejících nabídek; chybný detail je nejasný", () => {
    expect(parseAnnonceCheck(detail, url)).toEqual({ published: true, price: 149000 });
    expect(parseAnnonceCheck(detail.replace("90273891", "12345678"), url).published).toBeNull();
    expect(parseAnnonceCheck("<h1>Přihlášení</h1>", url).published).toBeNull();
  });
  it("považuje blokování, chyby a přesměrování za nejasné, jen 410 za stažení", async () => {
    const mock = vi.fn(); vi.stubGlobal("fetch", mock);
    mock.mockResolvedValueOnce(new Response(detail));
    expect(await checkListing(url, "www.annonce.cz")).toEqual({ published: true, price: 149000 });
    for (const status of [302, 403, 404, 410, 500]) {
      mock.mockResolvedValueOnce(new Response(null, { status }));
      expect((await checkListing(url, "www.annonce.cz")).published).toBe(status === 410 ? false : null);
    }
  });
});