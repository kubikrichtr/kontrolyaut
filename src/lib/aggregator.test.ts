import { describe, expect, it } from "vitest";
import { daysOnMarket, extractVehicleFacts, formatDays, parsePriceCzk } from "./aggregator";
import { parseBazosCategories, parseBazosListings, parseSourceList, sourceKind } from "./aggregator.server";

const card = (id: string, title: string, popis: string, price: string) => `<div class="inzeraty inzeratyflex">
<div class="inzeratynadpis"><a href="/inzerat/${id}/x.php"><img src="https://www.bazos.cz/img/1t/887/${id}.jpg?t=1" class="obrazek" alt=""></a>
<h2 class=nadpis><a href="/inzerat/${id}/x.php">${title}</a></h2><span class=velikost10> - <span class="ztop">TOP</span> - [8.12. 2026]</span><br>
<div class=popis>${popis}</div></div>
<div class="inzeratycena"><b><span translate="no">  ${price}</span></b></div>
<div class="inzeratylok">Brno<br>625 00</div><div class="inzeratyview">103 x</div>
<div class="inzeratyakce"><span onclick="odeslatakci('rating','1','2','Josef+Prodejce');">Ohodnotit uživatele</span></div></div>`;

describe("agregátor – Bazoš", () => {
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
  it("ze zadaného seznamu přijme jen HTTPS adresy a pozná podporovaný web", () => {
    expect(parseSourceList("https://auto.bazos.cz\nhttp://nebezpecne.cz, ftp://x.cz; https://user:pw@a.cz/ https://www.tipcars.com/?a=1#b")).toEqual(["https://auto.bazos.cz/", "https://www.tipcars.com/"]);
    expect(sourceKind("https://auto.bazos.cz/")).toBe("bazos");
    expect(sourceKind("https://www.tipcars.com/")).toBe("unsupported");
  });
  it("počítá dobu v nabídce od data vložení do stažení", () => {
    expect(daysOnMarket({ posted_on: "2026-12-01", first_seen_at: "2026-12-10T10:00:00Z", removed_at: "2026-12-15T12:00:00Z" }, new Date("2026-12-18T00:00:00Z"))).toBe(14);
    expect([0, 1, 3, 12].map(formatDays)).toEqual(["0 dní", "1 den", "3 dny", "12 dní"]);
    expect(daysOnMarket({ posted_on: null, first_seen_at: "2026-12-10T00:00:00Z", removed_at: null }, new Date("2026-12-18T00:00:00Z"))).toBe(8);
  });
});
