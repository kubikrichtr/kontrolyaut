import { afterEach, describe, expect, it, vi } from "vitest";
import { aggregatorSearchSchema, isSameVehicle, knownBrand, similarSearch, typeBenchmark, priceDifferencePercent, toTypePrices, nextPriceCheck, daysOnMarket, extractVehicleFacts, formatDays, parsePriceCzk, priceTimeline, removalWindowDays, toAggregatorStats } from "./aggregator";
import { parseSbazarListings, parseSbazarDetail, sbazarPageUrl, nextSbazarCursor, parseArvalListings, arvalPages, nextArvalPage, parseArvalDetailPrice, parseSautoPageCount, sautoSearchUrl, readConfiguredSources, parseCrawlInterval, sourceIsDue, pickCrawlSource, canCrawlSource, RECHECKS_PER_RUN, RECHECK_AFTER_HOURS, isListingPublished, checkListing, parseBazosDetailPrice, parseBazosCategories, parseBazosListings, parseSautoListings, parseSourceList, sourceKind } from "./aggregator.server";

afterEach(() => vi.unstubAllGlobals());

describe("agregátor – Sauto", () => {
  const item = {
    id: 211456803, name: "Mercedes-Benz Třídy S, S400D", category: { id: 838 }, deal_type: "sale",
    manufacturer_cb: { name: "Mercedes-Benz", seo_name: "mercedes-benz" },
    model_cb: { name: "Třídy S", seo_name: "tridy-s" }, additional_model_name: "S400D 4x4 long",
    manufacturing_date: "2023-06-01", tachometer: 44500, price: 2420000,
    fuel_cb: { name: "Nafta" }, gearbox_cb: { name: "Automatická" }, engine_power: 243,
    create_date: "2026-12-01T10:00:00", locality: { municipality: "Praha", zip: "15800", street: "Soukromá ulice" },
    images: [{ url: "//d19-a.sdn.cz/car.jpg" }], seller: { name: "Josef Prodejce", phone: "123456789" },
  };
  const payload = (items: unknown[]) => ({ results: items, pagination: { total: items.length }, status_code: 200 });

  it("pozná druhý zdroj a načte parametry i cenu bez údajů prodávajícího", () => {
    expect(sourceKind("https://www.sauto.cz/")).toBe("sauto");
    expect(sourceKind("https://sauto.cz/")).toBe("sauto");
    expect(sourceKind("https://www.sauto.cz.evil.test/")).toBe("unsupported");
    const result = parseSautoListings(payload([item]), 2026);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ external_id: "211456803", url: "https://www.sauto.cz/osobni/detail/mercedes-benz/tridy-s/211456803", year: 2023, mileage_km: 44500, price_czk: 2420000, fuel: "diesel", transmission: "automat", power_kw: 243, locality: "Praha", posted_on: "2026-12-01", image_url: "https://d19-a.sdn.cz/car.jpg?fl=exf|res,360,270,3|jpg,80,,1" });
    expect(JSON.stringify(result)).not.toMatch(/Josef|123456789|Soukromá/);
  });

  it("nepřijme jiné kategorie, neaktivní vozy ani neplatné odpovědi", () => {
    expect(parseSautoListings(payload([{ ...item, category: { id: 999 } }, { ...item, status: "inactive" }]), 2026).rows).toHaveLength(0);
    expect(() => parseSautoListings({ status_code: 401 }, 2026)).toThrow();
    const row = parseSautoListings(payload([{ ...item, price_by_agreement: true, images: [{ url: "https://evil.test/photo" }] }]), 2026).rows[0];
    expect(row?.price_czk).toBeNull();
    expect(row?.image_url).toBeNull();
  });

  it("kombinuje značku a cenové pásmo pouze v povolené adrese", () => {
    const filtered = sautoSearchUrl("www.sauto.cz", 400, { brand: "skoda", from: 300_000, to: 599_999 });
    expect(filtered).toContain("manufacturer_model_seo=skoda");
    expect(filtered).toContain("price_from=300000");
    expect(filtered).toContain("price_to=599999");
    expect(filtered).toContain("limit=200");
    expect(sautoSearchUrl("www.sauto.cz", 0)).toContain("price_from=80000");
    expect(sautoSearchUrl("www.sauto.cz", 0, { from: 10000, to: 99999 })).toContain("price_from=80000");
    expect(() => sautoSearchUrl("www.sauto.cz", 10_000)).toThrow();
    expect(() => sautoSearchUrl("evil.test", 0)).toThrow();
  });

  it("ověřuje Sauto přes detail API a neoznačí chybu ani přesměrování jako prodej", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const url = "https://www.sauto.cz/osobni/detail/mercedes-benz/tridy-s/211456803";
    expect(await isListingPublished(url, "www.sauto.cz")).toBe(false);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://www.sauto.cz/api/v1/items/211456803");
    for (const status of [410, 200, 302, 403, 500]) {
      fetchMock.mockResolvedValueOnce(new Response(null, { status }));
      expect(await isListingPublished(url, "www.sauto.cz")).toBe(status === 410 ? false : null);
    }
    // Sauto answers 200 for a deactivated ad too; only its status field says whether it is still on offer.
    for (const [state, expected] of [["active", true], ["inactive", false], [undefined, null]] as const) {
      fetchMock.mockResolvedValueOnce(Response.json({ status_code: 200, result: { id: 211456803, ...(state ? { status: state } : {}) } }));
      expect(await isListingPublished(url, "www.sauto.cz")).toBe(expected);
    }
    fetchMock.mockRejectedValueOnce(new Error("Network"));
    expect(await isListingPublished(url, "www.sauto.cz")).toBeNull();
  });
});

const card = (id: string, title: string, popis: string, price: string) => `<div class="inzeraty inzeratyflex">
<div class="inzeratynadpis"><a href="/inzerat/${id}/x.php"><img src="https://www.bazos.cz/img/1t/887/${id}.jpg?t=1" class="obrazek" alt=""></a>
<h2 class=nadpis><a href="/inzerat/${id}/x.php">${title}</a></h2><span class=velikost10> - <span class="ztop">TOP</span> - [8.12. 2026]</span><br>
<div class=popis>${popis}</div></div>
<div class="inzeratycena"><b><span translate="no">  ${price}</span></b></div>
<div class="inzeratylok">Brno<br>625 00</div><div class="inzeratyview">103 x</div>
<div class="inzeratyakce"><span onclick="odeslatakci('rating','1','2','Josef+Prodejce');">Ohodnotit uživatele</span></div></div>`;

describe("agregátor – Bazoš", () => {
  it("smazaný inzerát pozná podle přesměrování na hledání, změněný název nepočítá jako zmizení", async () => {
    const url = "https://auto.bazos.cz/inzerat/227899023/dacia-duster.php";
    const answer = (status: number, location?: string) => new Response(null, { status, ...(location ? { headers: { location } } : {}) });
    const cases: Array<[Response, boolean | null]> = [
      [answer(200), true],
      [answer(301, "https://auto.bazos.cz/inzeraty/dacia-duster/"), false],
      [answer(301, "/inzeraty/dacia-duster/"), false],
      [answer(410), false],
      [answer(404), null],
      [answer(301, "https://auto.bazos.cz/inzerat/227899023/jiny-nazev.php"), null],
      [answer(301, "https://jinde.example/inzeraty/dacia-duster/"), null],
      [answer(503), null],
    ];
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const [response, expected] of cases) {
      fetchMock.mockResolvedValueOnce(response);
      expect(await isListingPublished(url, "auto.bazos.cz")).toBe(expected);
    }
  });
  it("uvádí, mezi kterými kontrolami inzerát zmizel", () => {
    expect(removalWindowDays({ last_confirmed_at: "2026-12-10T08:00:00Z", removal_detected_at: null })).toBeNull();
    expect(removalWindowDays({ last_confirmed_at: "2026-12-10T08:00:00Z", removal_detected_at: "2026-12-12T20:00:00Z" })).toBe(3);
    // Doba prodeje: od data zveřejnění u zdroje do středu mezi oběma kontrolami.
    expect(daysOnMarket({ posted_on: "2026-12-01", first_seen_at: "2026-12-09T00:00:00Z", removed_at: "2026-12-11T14:00:00Z" }, new Date("2026-12-30T00:00:00Z"))).toBe(10);
  });
  it("načte z výpisu cenu, lokalitu, datum a parametry vozu bez jména prodejce", () => {
    const rows = parseBazosListings(card("227888887", "Mazda CX-5 2.0i 4x4 118 kW MANUÁL 1.MAJITEL", "BENZIN AWD, r.v. 2016, najeto 142 000 km, STK do 2028", "270 000 Kč"), "https://auto.bazos.cz/mazda/", "Mazda", 2026);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ external_id: "227888887", url: "https://auto.bazos.cz/inzerat/227888887/x.php", brand: "Mazda", model: "CX-5", year: 2016, mileage_km: 142000, fuel: "benzín", transmission: "manuál", power_kw: 118, price_czk: 270000, locality: "Brno", postal_code: "625 00", posted_on: "2026-12-08" });
    expect(JSON.stringify(rows)).not.toContain("Josef");
  });
  it("cenu dohodou ani symbolickou cenu nepočítá jako cenu", () => {
    expect(parsePriceCzk("Dohodou")).toBeNull();
    expect(parsePriceCzk("1 Kč")).toBeNull();
    expect(parsePriceCzk("  549 000 Kč")).toBe(549000);
  });
  it("rok platnosti STK nepovažuje za rok výroby a neznámé údaje nechá prázdné", () => {
    expect(extractVehicleFacts("Škoda", "Škoda Octavia Combi 2.0 TDI DSG", "STK do 2028, 185 tis. km", 2026)).toMatchObject({ model: "Octavia", year: null, mileage_km: 185000, fuel: "diesel", transmission: "automat" });
    expect(extractVehicleFacts("Alfa Romeo", "Alfa Romeo 147 1.9jtd 85kw", "", 2026).fuel).toBe("diesel");
    expect(extractVehicleFacts("Audi", "Audi A7 3.0TDI", "", 2026).fuel).toBe("diesel");
    expect(extractVehicleFacts("Škoda", "Prodám auto", "pěkný stav", 2026)).toEqual({ model: null, year: null, mileage_km: null, fuel: null, transmission: null, power_kw: null });
  });
  it("z hlavní stránky vezme jen rubriky značek osobních aut", () => {
    const html = `<div class="nadpismenu">Osobní auta</div><div class="barvalmenu"><div class="barvaleva"><a href="/audi/">Audi</a><a href="/skoda/">Škoda</a><a href="/ostatni/">Ostatní značky</a><br><a href="/nahradnidily/">Náhradní díly</a></div></div><div class="nadpismenu">Užitková vozidla</div><div class="barvalmenu"><div class="barvaleva"><a href="/dodavka/">Dodávky</a></div></div>`;
    expect(parseBazosCategories(html, "https://auto.bazos.cz/")).toEqual([
      { url: "https://auto.bazos.cz/audi/", brand: "Audi" },
      { url: "https://auto.bazos.cz/skoda/", brand: "Škoda" },
      { url: "https://auto.bazos.cz/ostatni/", brand: null },
    ]);
  });
});

describe("agregátor – zdroje a doba v nabídce", () => {
  it("přijme rozsahy nájezdu, ročníku a výkonu motoru pro porovnání konkrétních vozů", () => {
    expect(aggregatorSearchSchema.parse({ kmFrom: "50000", kmTo: "150000", yearFrom: "2018", yearTo: "2022", powerFrom: "80", powerTo: "150", fuel: "diesel" })).toMatchObject({
      kmFrom: 50000,
      kmTo: 150000,
      yearFrom: 2018,
      yearTo: 2022,
      powerFrom: 80,
      powerTo: 150,
      fuel: "diesel",
    });
    expect(aggregatorSearchSchema.parse({ powerFrom: "", powerTo: null, fuel: "neznámé" })).toMatchObject({ powerFrom: undefined, powerTo: undefined, fuel: undefined });
  });
  it("načítá zdroj po třech hodinách a respektuje změnu intervalu z administrace", () => {
    for (const value of [undefined, null, "", "chyba", "0", "-1", "0.5", "169"]) expect(parseCrawlInterval(value)).toBe(3);
    expect(parseCrawlInterval("3")).toBe(3);
    expect(parseCrawlInterval("6")).toBe(6);
    expect(parseCrawlInterval("12")).toBe(12);
    const last = "2026-12-19T00:00:00Z";
    expect(sourceIsDue(last, 3, Date.parse("2026-12-19T02:59:59Z"))).toBe(false);
    expect(sourceIsDue(last, 3, Date.parse("2026-12-19T03:00:00Z"))).toBe(true);
    expect(sourceIsDue(last, 6, Date.parse("2026-12-19T05:59:59Z"))).toBe(false);
    expect(sourceIsDue(last, 6, Date.parse("2026-12-19T06:00:00Z"))).toBe(true);
    expect(sourceIsDue(last, 12, Date.parse("2026-12-19T06:00:00Z"))).toBe(false);
    expect(sourceIsDue(null, 6, Date.parse(last))).toBe(true);
  });
  it("načte oba parametry z CARS-EU a použije výchozí 3 hodiny a 6 stránek", async () => {
    const mock = vi.fn().mockResolvedValueOnce(Response.json([
      { key: "aggregator_interval_hours", value: "3" },
      { key: "aggregator_sauto_pages_per_run", value: "6" },
    ])).mockResolvedValueOnce(Response.json([
      { key: "aggregator_interval_hours", value: "12" },
      { key: "aggregator_sauto_pages_per_run", value: "8" },
    ])).mockResolvedValueOnce(Response.json([]));
    vi.stubGlobal("fetch", mock);
    expect(await readConfiguredSources()).toMatchObject({ intervalHours: 3, sautoPages: 6 });
    expect(mock.mock.calls[0]?.[0]).toContain("aggregator_interval_hours,aggregator_sauto_pages_per_run");
    expect(await readConfiguredSources()).toMatchObject({ intervalHours: 12, sautoPages: 8 });
    expect(await readConfiguredSources()).toMatchObject({ intervalHours: 3, sautoPages: 6 });
  });
  it("přijímá nastavený počet stránek Sauto a drží bezpečný limit", () => {
    expect(parseSautoPageCount("6")).toBe(6);
    expect(parseSautoPageCount("3")).toBe(3);
    expect(parseSautoPageCount("8")).toBe(8);
    for (const value of [undefined, null, "", "chyba", "2", "9", "3.5"]) expect(parseSautoPageCount(value)).toBe(6);
  });
  it("ze zadaného seznamu přijme jen HTTPS adresy a pozná podporovaný web", () => {
    expect(parseSourceList("https://auto.bazos.cz\nhttp://nebezpecne.cz, ftp://x.cz; https://user:pw@a.cz/ https://www.tipcars.com/?a=1#b")).toEqual(["https://auto.bazos.cz/", "https://www.tipcars.com/"]);
    expect(sourceKind("https://auto.bazos.cz/")).toBe("bazos");
    expect(sourceKind("https://www.tipcars.com/")).toBe("tipcars");
    expect(sourceKind("https://tipcars.com/")).toBe("tipcars");
    expect(sourceKind("https://www.tipcars.com.evil.test/")).toBe("unsupported");
  });
  it("čekající TipCars nezpomaluje funkční zdroje a neověřuje se bez exportu", async () => {
    expect(["bazos", "sauto", "tipcars", "arval", "unsupported"].filter((kind) => canCrawlSource(kind))).toEqual(["bazos", "sauto", "arval"]);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await isListingPublished("https://www.tipcars.com/skoda/", "www.tipcars.com")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("při ověření inzerátu čte i aktuální cenu a cenu podobných inzerátů ignoruje", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const sauto = "https://www.sauto.cz/osobni/detail/skoda/octavia/211456803";
    fetchMock.mockResolvedValueOnce(Response.json({ result: { status: "active", price: 455000, price_by_agreement: null } }));
    expect(await checkListing(sauto, "www.sauto.cz")).toEqual({ published: true, price: 455000 });
    fetchMock.mockResolvedValueOnce(Response.json({ result: { status: "active", price: 1, price_by_agreement: true } }));
    expect(await checkListing(sauto, "www.sauto.cz")).toEqual({ published: true, price: null });
    fetchMock.mockResolvedValueOnce(Response.json({ result: { status: "inactive", price: 455000 } }));
    expect(await checkListing(sauto, "www.sauto.cz")).toEqual({ published: false, price: null });
    const detail = `<tr><td height="22px" width="25%"><br>Cena:</td><td colspan=2><br><b><span translate="no">  69 999 Kč</span></b></td></tr>
<div class="inzeratycena"><b><span translate="no">  294 999 Kč</span></b></div>`;
    fetchMock.mockResolvedValueOnce(new Response(detail, { status: 200 }));
    expect(await checkListing("https://auto.bazos.cz/inzerat/227828196/x.php", "auto.bazos.cz")).toEqual({ published: true, price: 69999 });
    const rewritten = `<title>ŠKODA OCTAVIA III COMBI 1.6TDI 81kw, r.v.2016, AMBITION - Zlín | Bazoš.cz</title>
<div class="drobky"><a href="https://www.bazos.cz/" title="Inzerce Bazoš">Hlavní stránka</a>  > <a href="https://auto.bazos.cz/">Auto</a> > <a href="https://auto.bazos.cz/skoda/">Škoda</a> > <b>Inzerát č. 227334631</b></div>${detail}`;
    fetchMock.mockResolvedValueOnce(new Response(rewritten, { status: 200 }));
    const check = await checkListing("https://auto.bazos.cz/inzerat/227334631/kia-sorento.php", "auto.bazos.cz");
    expect(check).toEqual({ published: true, price: 69999, vehicle: { brand: "Škoda", model: "Octavia" } });
    // Přepsaný inzerát: pod číslem Kie Sorento je teď Škoda Octavia.
    expect(isSameVehicle({ brand: "Kia", model: "Sorento" }, check.vehicle!)).toBe(false);
    expect(isSameVehicle({ brand: "Škoda", model: "Octavia" }, check.vehicle!)).toBe(true);
    expect(isSameVehicle({ brand: "Škoda", model: "Kodiaq" }, check.vehicle!)).toBe(false);
    // Neznámá značka nebo model nikdy neznamená jiné auto.
    expect(isSameVehicle({ brand: "Škoda", model: null }, check.vehicle!)).toBe(true);
    expect(isSameVehicle({ brand: null, model: null }, check.vehicle!)).toBe(true);
    expect(isSameVehicle({ brand: "skoda", model: "OCTAVIA" }, check.vehicle!)).toBe(true);
    expect(parseBazosDetailPrice(`<div class="inzeratycena"><b><span translate="no">  294 999 Kč</span></b></div>`)).toBeNull();
    expect(parseBazosDetailPrice(`<td>Cena:</td><td><b><span translate="no">Dohodou</span></b></td>`)).toBeNull();
  });
  it("inzerát se stálou cenou ověřuje stále řidčeji, po změně ceny zase po 12 hodinách", () => {
    expect(nextPriceCheck(250000, 250000, 0)).toEqual({ unchangedChecks: 1, delayHours: 24 });
    expect(nextPriceCheck(250000, 250000, 1)).toEqual({ unchangedChecks: 2, delayHours: 48 });
    expect(nextPriceCheck(250000, 250000, 2)).toEqual({ unchangedChecks: 3, delayHours: 96 });
    // Nejdéle čtyři dny, aby zmizení inzerátu zůstalo časově ohraničené.
    expect(nextPriceCheck(250000, 250000, 3)).toEqual({ unchangedChecks: 3, delayHours: 96 });
    expect(nextPriceCheck(250000, 239000, 3)).toEqual({ unchangedChecks: 0, delayHours: 12 });
    expect(nextPriceCheck(null, 239000, 2)).toEqual({ unchangedChecks: 0, delayHours: 12 });
    // Nepřečtená cena není ani změna, ani potvrzení.
    expect(nextPriceCheck(250000, null, 2)).toEqual({ unchangedChecks: 2, delayHours: 48 });
  });
  it("zvyšuje dávku kontrol o čtvrtinu a umožní další kontrolu po 12 hodinách", () => {
    expect(RECHECKS_PER_RUN).toBe(30);
    expect(RECHECK_AFTER_HOURS).toBe(12);
    expect(RECHECKS_PER_RUN + parseSautoPageCount("8")).toBeLessThanOrEqual(38);
  });
  it("počítá dobu v nabídce od data vložení do stažení", () => {
    expect(daysOnMarket({ posted_on: "2026-12-01", first_seen_at: "2026-12-10T10:00:00Z", removed_at: "2026-12-15T12:00:00Z" }, new Date("2026-12-18T00:00:00Z"))).toBe(14);
    expect([0, 1, 3, 12].map(formatDays)).toEqual(["0 dní", "1 den", "3 dny", "12 dní"]);
    expect(daysOnMarket({ posted_on: null, first_seen_at: "2026-12-10T00:00:00Z", removed_at: null }, new Date("2026-12-18T00:00:00Z"))).toBe(8);
  });

  it("z historie cen sestaví změny od nejstarší a stejnou cenu nepočítá jako změnu", () => {
    expect(priceTimeline([
      { price_czk: 280_000, recorded_at: "2026-12-12T08:00:00Z" },
      { price_czk: 300_000, recorded_at: "2026-12-01T08:00:00Z" },
      { price_czk: 300_000, recorded_at: "2026-12-05T08:00:00Z" },
      { price_czk: 285_000, recorded_at: "2026-12-15T08:00:00Z" },
    ])).toEqual([
      { price_czk: 300_000, recorded_at: "2026-12-01T08:00:00Z", change: null },
      { price_czk: 280_000, recorded_at: "2026-12-12T08:00:00Z", change: -20_000 },
      { price_czk: 285_000, recorded_at: "2026-12-15T08:00:00Z", change: 5_000 },
    ]);
    expect(priceTimeline([])).toEqual([]);
  });

  it("převede průměrnou cenu a dobu do stažení na celé koruny a dny", () => {
    expect(toAggregatorStats({
      active_count: 12,
      average_price: "360607.49",
      median_price: 255000,
      removed_count: "3",
      average_days: "12.5",
      median_days: 12,
      median_removed_price: null,
    })).toEqual({
      activeCount: 12,
      averagePrice: 360607,
      medianPrice: 255000,
      removedCount: 3,
      averageDays: 13,
      medianDays: 12,
      medianRemovedPrice: null,
    });
    expect(toAggregatorStats(undefined)).toMatchObject({ averagePrice: null, averageDays: null, activeCount: 0, removedCount: 0 });
  });
});

describe("agregátor – průměrná cena typu a podobné vozy", () => {
  const prices = (soldCount: number, averageSoldPrice: number | null, offeredCount: number, averageOfferedPrice: number | null) =>
    ({ ...toTypePrices(), soldCount, averageSoldPrice, offeredCount, averageOfferedPrice });
  it("podobné vozy mají stejnou značku, model a palivo a ročník nejvýše o 2 roky jinak", () => {
    expect(similarSearch({ brand: "Škoda", model: "Octavia", year: 2018, fuel: "diesel" })).toEqual({ brand: "Škoda", model: "Octavia", yearFrom: 2016, yearTo: 2020, fuel: "diesel" });
    expect(similarSearch({ brand: "Škoda", model: null, year: null, fuel: null })).toEqual({ brand: "Škoda" });
    expect(similarSearch({ brand: null, model: null, year: 2018, fuel: "diesel" })).toBeNull();
  });
  it("vůz se porovnává nejdřív s prodanými vozy blízkých ročníků, při málo datech s širším vzorkem", () => {
    const years = { ...prices(3, 300000, 10, 330000), yearFrom: 2016, yearTo: 2020 };
    expect(typeBenchmark({ model: prices(9, 250000, 40, 280000), years })).toEqual({ price: 300000, label: "průměr prodaných vozů ročníků 2016–2020" });
    expect(typeBenchmark({ model: prices(9, 250000, 40, 280000), years: { ...years, soldCount: 2 } })?.price).toBe(250000);
    expect(typeBenchmark({ model: prices(2, 250000, 40, 280000), years: { ...years, soldCount: 2 } })?.price).toBe(330000);
    expect(typeBenchmark({ model: prices(0, null, 2, 280000), years: null })).toBeNull();
  });
  it("rozdíl proti průměru je v celých procentech a bez ceny nebo průměru se neuvádí", () => {
    expect(priceDifferencePercent(270000, 300000)).toBe(-10);
    expect(priceDifferencePercent(330000, 300000)).toBe(10);
    expect(priceDifferencePercent(null, 300000)).toBeNull();
    expect(priceDifferencePercent(270000, null)).toBeNull();
  });
  it("průměry z databáze se převádějí na celé koruny a dny, chybějící vzorek zůstává prázdný", () => {
    expect(toTypePrices({ sold_count: "4", average_sold_price: "251250.5", median_sold_price: 249000, average_days: "31.4", offered_count: 12, average_offered_price: null, period_average_price: "262000.2", period_days: "2", period_since: "2026-12-19" }))
      .toEqual({ soldCount: 4, averageSoldPrice: 251251, medianSoldPrice: 249000, averageDays: 31, offeredCount: 12, averageOfferedPrice: null, periodAveragePrice: 262000, periodDays: 2, periodSince: "2026-12-19" });
  });
});

describe("agregátor – Arval", () => {
  const card = (href: string, title: string, variant: string, usage: string, price: string, details: string[], image = "/image/92815-9804-right11-3573270-525-345-2-0.webp") => `<div><div class="content-container"><div class="content">
    <div class="title-info"><h2>${title}  </h2><div class="info model-info">${variant}</div>
      <div class="photo"><div><a href="${href}"><img alt="Pohled zepředu" src="${image}"></a></div></div>
      <div class="info">${usage}</div></div>
    <div class="prices"><div class="price-discount">839 000 Kč</div><div class="price"><div class="price-leasing-inner"><p class="price">${price}</p><p class="note">vč. DPH</p></div></div>
      <div class="detail"><a class="button-basic" href="${href}" data-offer-button>Zobrazit nabídku</a></div></div>
    <div class="info2">${details.map((line) => `<div>${line}</div>`).join("")}<div class="leasing">&nbsp;</div></div></div></div></div>`;
  const usage = (km: string, date: string) => `<div><span class="info-icon mileage"></span>${km}</div><div><span class="info-icon commissioning"></span>v provozu od: ${date}</div>`;
  const page = "https://www.arvalauto.cz/nabidka-vozu/prodej/ojeta-vozidla/";

  it("z výpisu čte vůz, cenu s DPH, nájezd, rok, palivo, převodovku a fotku", () => {
    const html = card("/cz/prodej/ojeta-vozidla/volvo/osobni/92815/cena-s-dph/", "Volvo XC 40", "Osobní", usage("10 307 km", "09/2023"), "675 000 Kč", ["Benzín, Převodovka automatická", "120 kW (163 PS)"])
      + card("/cz/prodej/ojeta-vozidla/skoda/oct-combi-2-0tdi-110-style-at/94046/cena-s-dph/", "Škoda Octavia Combi &#039;20", "Oct.Combi 2.0TDI 110 Style AT", usage("98 500 km", "03/2022"), "459 000 Kč", ["Nafta, Převodovka manuální", "110 kW (150 PS)"], "https://cizi.test/x.webp")
      + card("/cz/operativni-leasing/nova-vozidla/bmw/sdrive18i-at/85000/cena-s-dph/", "BMW X1", "", "", "1 Kč", [])
      + `<a class="button-more productPaginationNextButton" href="/pages.script.php?action=cars-pos&pos=18">Další</a>`;
    const { rows, hasNext } = parseArvalListings(html, page, 2026);
    expect(hasNext).toBe(true);
    expect(rows).toEqual([
      { external_id: "92815", url: "https://www.arvalauto.cz/cz/prodej/ojeta-vozidla/volvo/osobni/92815/cena-s-dph/", title: "Volvo XC 40", snippet: "Osobní, Benzín, Převodovka automatická, 120 kW (163 PS), 10 307 km, v provozu od: 09/2023",
        brand: "Volvo", model: "XC40", year: 2023, mileage_km: 10307, fuel: "benzín", transmission: "automat", power_kw: 120, price_czk: 675000,
        image_url: "https://www.arvalauto.cz/image/92815-9804-right11-3573270-525-345-2-0.webp", locality: null, postal_code: null, posted_on: null },
      expect.objectContaining({ external_id: "94046", title: "Škoda Octavia Combi '20", brand: "Škoda", model: "Octavia", year: 2022, mileage_km: 98500, fuel: "diesel", transmission: "manuál", power_kw: 110, price_czk: 459000, image_url: null }),
    ]);
    expect(parseArvalListings(card("/cz/prodej/ojeta-vozidla/mercedes/vito-116cdi-l-kawa/93001/cena-s-dph/", "Mercedes Vito W447", "Vito 116CDI L KAWA", usage("120 000 km", "01/2021"), "520 000 Kč", ["Nafta, Převodovka automatická"]), page, 2026))
      .toEqual({ hasNext: false, rows: [expect.objectContaining({ brand: "Mercedes-Benz", model: "Vito" })] });
  });
  it.each([
    ["Kia", "Kia ProCeed '19", "ProCeed"],
    ["Cupra", "Cupra Formentor '21", "Formentor"],
    ["Cupra", "Cupra Born", "Born"],
    ["Citroën", "Citroen Jumper ChassisCab", "Jumper"],
    ["Peugeot", "Peugeot Boxer-LCV-2014", "Boxer"],
    ["Ford", "Ford TransitConnect", "Transit Connect"],
    ["Ford", "Ford * Trans.Connect '18", "Transit Connect"],
    ["Volkswagen", "Volkswagen ID Buzz '22", "ID. Buzz"],
    ["Volkswagen", "Volkswagen Taigo '21", "Taigo"],
    ["Nissan", "Nissan *Townstar '23 BEV", "Townstar"],
    ["Opel", "Opel * Movano '22", "Movano"],
    ["Renault", "Renault Express", "Express"],
    ["Renault", "Renault Kangoo Express 1.5 dCi", "Kangoo"],
    ["Renault", "Renault Clio Express", "Clio"],
    ["Jeep", "Jeep Compass", "Compass"],
    ["Lexus", "Lexus UX-ZA10-2018", "UX"],
    ["DS", "DS DS7", "DS7"],
    ["Vauxhall", "Vauxhall Insignia Sports Tourer", "Insignia"],
  ])("model Arvalu %s / %s zpřístupní ceny a podobné vozy", (brand, title, model) => {
    const row = parseArvalListings(card("/cz/prodej/ojeta-vozidla/auto/test/93001/cena-s-dph/", title, "", usage("120 000 km", "01/2021"), "520 000 Kč", ["Benzín, Převodovka automatická"]), page, 2026).rows[0];
    expect(row).toMatchObject({ brand, model, year: 2021, fuel: "benzín" });
    expect(similarSearch(row!)).toEqual({ brand, model, yearFrom: 2019, yearTo: 2023, fuel: "benzín" });
  });
  it("značku pozná podle začátku názvu ve tvaru, který používá vyhledávání", () => {
    expect(knownBrand("Citroen Jumper")).toBe("Citroën");
    expect(knownBrand("Mercedes Vito W447")).toBe("Mercedes-Benz");
    expect(knownBrand("Škoda Octavia")).toBe("Škoda");
    expect(knownBrand("Neznámá značka")).toBeNull();
  });
  it("prochází výpis po šesti stránkách a po poslední začíná znovu", () => {
    expect(arvalPages(0)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(arvalPages(31)).toEqual([31, 32, 33, 34, 35, 36]);
    const more = { hasNext: true };
    expect(nextArvalPage(1, [more, more, more, more, more, more])).toBe(7);
    expect(nextArvalPage(7, [more, more, null, more, more, more])).toBe(9);
    expect(nextArvalPage(37, [{ hasNext: false }, null, null, null, null, null])).toBe(1);
    expect(nextArvalPage(40, [null, null, null, null, null, null])).toBe(1);
  });
  it("při ověření čte cenu s DPH a prodaný vůz pozná podle přesměrování na obecnou nabídku", async () => {
    const detail = `<div class="--price-block"><div data-with-vat ><div><span class="--old-price-value"><strike>839 000 Kč</strike></span></div><div><span class="--price-value" data-price-value-text>675 000 Kč</span> <span class="--vat">vč. DPH</span></div></div><div data-without-vat><span data-price-value-text>557 851 Kč</span></div></div>`;
    expect(parseArvalDetailPrice(detail)).toBe(675000);
    const url = "https://www.arvalauto.cz/cz/prodej/ojeta-vozidla/volvo/osobni/92815/cena-s-dph/";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const forward = (location: string) => new Response(null, { status: 307, headers: { location } });
    fetchMock.mockResolvedValueOnce(new Response(detail, { status: 200 }));
    expect(await checkListing(url, "www.arvalauto.cz")).toEqual({ published: true, price: 675000 });
    fetchMock.mockResolvedValueOnce(forward("https://www.arvalauto.cz/nabidka-vozu/operativni-leasing/nova-vozidla/cena-bez-dph/"));
    expect(await checkListing(url, "www.arvalauto.cz")).toEqual({ published: false, price: null });
    fetchMock.mockResolvedValueOnce(forward("https://www.arvalauto.cz/cz/operativni-leasing/nova-vozidla/bmw/sdrive18i-at/92815/cena-s-dph/48mesicu/"));
    expect(await checkListing(url, "www.arvalauto.cz")).toEqual({ published: false, price: null });
    fetchMock.mockResolvedValueOnce(forward("/cz/prodej/ojeta-vozidla/volvo/xc40-novy-nazev/92815/cena-s-dph/"));
    expect(await checkListing(url, "www.arvalauto.cz")).toEqual({ published: null, price: null });
    fetchMock.mockResolvedValueOnce(forward("https://jinde.test/"));
    expect(await checkListing(url, "www.arvalauto.cz")).toEqual({ published: null, price: null });
    fetchMock.mockResolvedValueOnce(new Response("", { status: 503 }));
    expect(await checkListing(url, "www.arvalauto.cz")).toEqual({ published: null, price: null });
  });
});


describe("agregátor – Sbazar", () => {
  const item = { id: 235693008, seo_name: "235693008-skoda-octavia", name: "Škoda Octavia RS", category: { id: 152, name: "Škoda" }, status: "active", price: 840000, create_date: "2026-11-09T14:28:02", description: "Stav tachometru: 29513 km\nV provozu od: 22.07.2025\nVIN: TMBAV8NX5SM055355\nPalivo: Benzín\nVýkon: 195 kW\nKlimatizace: Automatická\nPřevodovka: Manuální\nSTK do: 22.07.2029\nKontakt: Josef Novák +420800121111", images: [{ url: "//d46-a.sdn.cz/car.jpeg" }], locality: { municipality: "Praha", street: "Soukromá", zip: "15800" }, phone: "+420800121111", user: { name: "Josef Novák" } };
  const url = "https://www.sbazar.cz/inzerat/235693008-skoda-octavia";
  it("povolí jen přesný host a vozidla z automobilových rubrik, nikoli díly", () => {
    expect(sourceKind("https://www.sbazar.cz/")).toBe("sbazar");
    expect(sourceKind("https://sbazar.cz/")).toBe("sbazar");
    expect(sourceKind("https://www.sbazar.cz.evil.test/")).toBe("unsupported");
    expect(canCrawlSource("sbazar")).toBe(true);
    const payload = { pagination: {total:5}, results: [item, { ...item, category: { id: 4 } }, { ...item, name: "Škoda Octavia na díly" }, { ...item, sold: true }, { ...item, seo_name: "235693008-https://evil.test" }] };
    expect(parseSbazarListings(payload, "www.sbazar.cz")).toEqual({ candidates: [{ id: "235693008", url }], count: 5, total: 5 });
    expect(() => parseSbazarListings("<html>Login</html>", "www.sbazar.cz")).toThrow();
    expect(() => sbazarPageUrl("evil.test", 1)).toThrow();
  });
  it("přečte cenu, rok, nájezd a fotografii bez kontaktů, VIN a záměny klimatizace za převodovku", () => {
    const row = parseSbazarDetail(({ result: item }), url, 2026);
    expect(row).toMatchObject({ price_czk: 840000, year: 2025, mileage_km: 29513, fuel: "benzín", transmission: "manuál", power_kw: 195, brand: "Škoda", model: "Octavia", posted_on: "2026-11-09", image_url: "https://d46-a.sdn.cz/car.jpeg?fl=exf|crr,1.33333,2|res,640,480,1|wrm,/watermark/sbazar.png,10,10|webp,75" });
    expect(JSON.stringify(row)).not.toMatch(/Novák|800121111|TMBAV8|Soukromá/);
    const missing = parseSbazarDetail(({ result: { ...item, description: "", images: [{ url: "https://evil.test/x" }] } }), url, 2026);
    expect(missing).toMatchObject({ price_czk: 840000, image_url: null, year: null, mileage_km: null });
    expect(parseSbazarDetail(({ result: { ...item, price_by_agreement: true } }), url, 2026)).toMatchObject({ price_czk: null, year: 2025, mileage_km: 29513 });
    expect(() => parseSbazarDetail(({ result: { ...item, id: 42 } }), url, 2026)).toThrow();
  });
  it("nepustí mezi vozy příslušenství, sběratelské předměty ani inzeráty bez ceny a údajů o voze", () => {
    const detail = (extra: Record<string, unknown>) => parseSbazarDetail({ result: { ...item, description: "", ...extra } }, url, 2026);
    expect(detail({ name: "motorový olej Castrol EDGE 5w-40 Turbo Diesel", price: 0, price_by_agreement: true })).toBeNull();
    expect(detail({ name: "Nové reproduktory do auta", price: 0, price_by_agreement: true })).toBeNull();
    expect(detail({ name: "pamětní medaile plaketa Škoda Forman Favorit", price: 5999 })).toBeNull();
    expect(detail({ name: "Prodám střešní koš na Jeep grand Cherokee", price: 6000, description: "Rok 2006, 150000 km" })).toBeNull();
    expect(detail({ name: "Zimní kola na Škoda Octavia", price: 12000 })).toBeNull();
    expect(detail({ name: "Škoda Felicia", price: 7000 })).toBeNull();
    expect(detail({ name: "Škoda Felicia", price: 7000, description: "Rok výroby: 1998\nStav tachometru: 180000 km" })).toMatchObject({ price_czk: 7000, year: 1998, mileage_km: 180000 });
    expect(detail({ name: "Ford Mondeo 2.2 diesel kombi, 114 kW, 2005, tažné", price_by_agreement: true, description: "Rok 2005, najeto 390000 km" })).toMatchObject({ price_czk: null });
    expect(detail({ name: "Škoda Octavia 3, 1.0 TSI Style,2018 ČR,serv.kniha", price: 249900 })).not.toBeNull();
    expect(detail({ name: "Škoda Octavia combi, zimní kola, střešní nosič", price: 150000 })).not.toBeNull();
    const list = { pagination: { total: 2 }, results: [item, { ...item, name: "Prodám střešní koš na Jeep grand Cherokee", price: 6000 }] };
    expect(parseSbazarListings(list, "www.sbazar.cz").candidates).toHaveLength(1);
  });
  it("nezamění kapacitu baterie v kWh za výkon motoru v kW", () => {
    const electric = { ...item, name: "Hyundai Kona 64 kWh", category: { id: 208, name: "Hyundai" }, description: "Elektromobil, rok 2022, 63000 km" };
    expect(parseSbazarDetail({ result: electric }, url, 2026)).toMatchObject({ power_kw: null, fuel: "elektro", year: 2022, mileage_km: 63000 });
    expect(parseSbazarDetail({ result: { ...electric, description: "Elektromobil, výkon: 150 kW" } }, url, 2026)?.power_kw).toBe(150);
  });
  it("rotuje po šestnácti vozech bez vynechání zbytku stránky a vrací se po poslední", () => {
    expect(nextSbazarCursor(0, 16, 58)).toBe(24);
    expect(nextSbazarCursor(40, 16, 58)).toBe(56);
    expect(nextSbazarCursor(56, 2, 58)).toBe(8);
    expect(sbazarPageUrl("www.sbazar.cz", 2)).toBe("https://www.sbazar.cz/api/v1/items/search?category_id=170&limit=16&offset=2&sort=-create_date");
  });
  it("ověří cenu i zmizení a nikdy nepovažuje přihlášení či chybu za prodej", async () => {
    const mock = vi.fn(); vi.stubGlobal("fetch", mock);
    mock.mockResolvedValueOnce(Response.json(({ result: item })));
    expect(await checkListing(url, "www.sbazar.cz")).toEqual({ published: true, price: 840000 });
    for (const patch of [{ sold: true }, { status: "inactive" }, { status: "deleted" }]) {
      mock.mockResolvedValueOnce(Response.json(({ result: { ...item, ...patch } })));
      expect((await checkListing(url, "www.sbazar.cz")).published).toBe(false);
    }
    for (const status of [404, 410, 302, 403, 500]) {
      mock.mockResolvedValueOnce(new Response(null, { status }));
      expect((await checkListing(url, "www.sbazar.cz")).published).toBe([404, 410].includes(status) ? false : null);
    }
    for (const html of ["<h1>Login</h1>", ({ result: { ...item, id: 42 } })]) {
      mock.mockResolvedValueOnce(typeof html === "string" ? new Response(html) : Response.json(html));
      expect((await checkListing(url, "www.sbazar.cz")).published).toBeNull();
    }
  });
});

describe("samostatný plán Sauta", () => {
  const now = Date.parse("2026-12-29T15:00:00Z");
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

  it("vlastní plán načte Sauto každých 30 minut bez ohledu na společný interval", () => {
    const rows = [{ kind: "bazos", last_run_at: ago(600) }, { kind: "sauto", last_run_at: ago(30) }];
    expect(pickCrawlSource(rows, "sauto", 3, now)?.kind).toBe("sauto");
  });

  it("hodinová fronta střídá ostatní zdroje a čerstvě načtené Sauto přeskočí", () => {
    const rows = [{ kind: "sauto", last_run_at: ago(30) }, { kind: "bazos", last_run_at: ago(200) }, { kind: "arval", last_run_at: ago(100) }];
    expect(pickCrawlSource(rows, "scheduled", 3, now)?.kind).toBe("bazos");
    expect(pickCrawlSource([{ kind: "sauto", last_run_at: ago(30) }], "scheduled", 3, now)).toBeUndefined();
  });

  it("když vlastní plán Sauta vypadne, hodinová fronta ho po intervalu převezme", () => {
    expect(pickCrawlSource([{ kind: "sauto", last_run_at: ago(181) }], "scheduled", 3, now)?.kind).toBe("sauto");
  });

  it("bez Sauta mezi zdroji vlastní plán nenačte jiný zdroj", () => {
    expect(pickCrawlSource([{ kind: "bazos", last_run_at: null }], "sauto", 3, now)).toBeUndefined();
  });
});
