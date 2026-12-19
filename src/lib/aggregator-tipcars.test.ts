import { afterEach, describe, expect, it, vi } from "vitest";
import { canCrawlSource, sourceInterval } from "./aggregator.server";
import { TipcarsExportError, decodeTipcarsXml, parseTipcarsFeed, parseTipcarsFirms, parseTipcarsTimes, runTipcars, tipcarsCode } from "./aggregator-tipcars.server";

afterEach(() => vi.unstubAllGlobals());

const car = (fields: Record<string, string>, extra = "") => `<car>${Object.entries({
  custom_car_id: "0105", neverejny: "", date_in: "2026-11-02", kategorie_klic: "O", kind_klic: "A", manufacturer_text: "Škoda", model_text: "Octavia", type_info: "2.0 TDI Style",
  body_text: "kombi", color_text: "šedá metalíza", vin: "TMBJJ7NE0G0000000", fuel_klic: "B", fuel_text: "nafta", tachometr: "146086", tachometr_unit_klic: "A", made_date: "201805",
  condition_text: "velmi dobrý", price_2: "318000", price_end_2: "318000", vat_2: "1", payment_2: "0", note: "Volejte 777 123 456, automatická převodovka DSG", engine_power: "110", engine_power_klic: "A", ...fields,
}).map(([name, value]) => `<${name}>${value}</${name}>`).join("")}${extra}</car>`;
const firm = (code: string, cars: string) => `<firma><firma_udaje><client>${code}</client><nazev>Autobazar Novák &amp; syn</nazev><ulice>Hlavní 1</ulice><obec>Říčany</obec><psc>251 01</psc><telefon>777123456</telefon><email>a@b.cz</email><www>b.cz</www></firma_udaje><cars>${cars}</cars></firma>`;
const doc = (body: string) => `<?xml version="1.0" encoding="windows-1250"?>\n<ebm>${body}</ebm>\n`;
const photos = `<photos><photo datum="2026-11-02 09:17:58"><nazev>99980105_2.jpg</nazev><main>0</main></photo><photo datum="2026-11-03 10:00:00"><nazev>99980105_1.jpg</nazev><main>1</main></photo></photos><photo_3D>0</photo_3D>`;

describe("TipCars – XML export", () => {
  it("z nabídky prodejce přečte jen údaje o voze, nikdy prodejce ani kontakty", () => {
    const { complete, firms } = parseTipcarsFeed(doc(firm("9998", car({}, photos))), 2026);
    expect(complete).toBe(true);
    expect(firms[0]?.rows).toEqual([{
      external_id: "9998-0105-20261102", url: "https://www.tipcars.com/", title: "Škoda Octavia 2.0 TDI Style", snippet: "2.0 TDI Style, kombi, šedá metalíza, velmi dobrý",
      image_url: null, brand: "Škoda", model: "Octavia", year: 2018, mileage_km: 146086, fuel: "diesel", transmission: "automat", power_kw: 110, price_czk: 318000,
      locality: "Říčany", postal_code: "251 01", posted_on: "2026-11-02",
    }]);
    expect(firms[0]?.photos).toEqual([{ external_id: "9998-0105-20261102", file_name: "99980105_1.jpg", stamp: "2026-11-03 10:00:00" }]);
    expect(JSON.stringify(firms)).not.toMatch(/Novák|777|a@b\.cz|TMBJJ7/);
  });

  it("přeskočí jiná než ojetá osobní vozidla a inzeráty, které prodejce nechce zveřejnit", () => {
    const cars = [car({ custom_car_id: "1", kind_klic: "C" }), car({ custom_car_id: "2", kategorie_klic: "D" }), car({ custom_car_id: "3", neverejny: "B" }), car({ custom_car_id: "4", neverejny: "XA" }), car({ custom_car_id: "5", neverejny: "A" })];
    expect(parseTipcarsFeed(doc(firm("9998", cars.join(""))), 2026).firms[0]?.rows.map((row) => row.external_id)).toEqual(["9998-5-20261102"]);
  });

  it("cenu bez DPH dopočítá s DPH, akontaci leasingu za cenu nepovažuje a převádí míle a koně", () => {
    const rows = parseTipcarsFeed(doc(firm("9998", [
      car({ custom_car_id: "1", price_end_2: "200000", vat_2: "0" }),
      car({ custom_car_id: "2", payment_2: "4500" }),
      car({ custom_car_id: "3", tachometr: "100000", tachometr_unit_klic: "B", engine_power: "150", engine_power_klic: "B", tachometr_unit_text: "mil" }),
      car({ custom_car_id: "4", tachometr: "0", made_date: "neuvedeno" }),
    ].join(""))), 2026).firms[0]?.rows ?? [];
    expect(rows.map((row) => row.price_czk)).toEqual([242000, null, 318000, 318000]);
    expect(rows[2]).toMatchObject({ mileage_km: 160934, power_kw: 110 });
    expect(rows[3]).toMatchObject({ mileage_km: null, year: null });
  });

  it("pozná odmítnutého prodejce, chybu exportu a neúplnou odpověď", () => {
    const refused = `<firma><firma_udaje><client>1234</client><chyba>Nemate povoleni firmy stahovat jeji data</chyba></firma_udaje></firma>`;
    expect(parseTipcarsFeed(doc(refused), 2026).firms[0]).toMatchObject({ firm: "1234", error: "Nemate povoleni firmy stahovat jeji data", rows: [] });
    expect(parseTipcarsFeed(doc(firm("9998", car({}))).replace("</ebm>", ""), 2026).complete).toBe(false);
    const error = `<?xml version="1.0" encoding="windows-1250"?>\n<ebm>\n<chyba_kod>8</chyba_kod>\n<chyba>[8] - V parametrech pozadavku je neplatny registracni kod R.\n</chyba>\n</ebm>`;
    expect(() => parseTipcarsFirms(error)).toThrow(TipcarsExportError);
    expect(() => parseTipcarsFeed(error, 2026)).toThrow("TipCars export error 8");
  });

  it("čte seznam povolených prodejců, časy změn a české znaky ve Windows-1250", () => {
    expect(parseTipcarsFirms(doc("<firma><licence>0548</licence><jmeno>A</jmeno></firma><firma><licence>9998</licence></firma><firma><licence>x;y</licence></firma>"))).toEqual(["0548", "9998"]);
    expect([...parseTipcarsTimes(doc("<firma><client>0548</client><cas>2026-12-01 17:02:26</cas></firma><firma><client>9998</client><chyba>Firma neni klientem TipCars</chyba></firma>"))]).toEqual([["0548", "2026-12-01 17:02:26"], ["9998", null]]);
    const bytes = Uint8Array.from([...'<?xml version="1.0" encoding="windows-1250"?><a>'].map((char) => char.charCodeAt(0)).concat([0x8a, 0x6b, 0x6f, 0x64, 0x61, 0x20, 0x9e, 0x6c, 0x75, 0x9d, 0x6f, 0x75, 0xe8, 0x6b, 0xfd, 0x20, 0x6b, 0xf9, 0xf2]));
    expect(decodeTipcarsXml(bytes)).toContain("Škoda žluťoučký kůň");
  });

  it("zapne se až s registračním kódem a stahuje nejvýše dvakrát denně", () => {
    expect(tipcarsCode(undefined)).toBe("");
    expect(tipcarsCode(" 003acx ")).toBe("003acx");
    expect(tipcarsCode("a&F=1")).toBe("");
    expect(canCrawlSource("tipcars", false)).toBe(false);
    expect(canCrawlSource("tipcars", true)).toBe(true);
    expect(sourceInterval("tipcars", 6)).toBe(12);
    expect(sourceInterval("tipcars", 24)).toBe(24);
    expect(sourceInterval("sauto", 6)).toBe(6);
  });

  it("stáhne jen změněné nabídky a zmizení zapíše jen z úplné odpovědi prodejce", async () => {
    const targets = [
      { id: "t1", url: "tipcars:firma:1111", feed_stamp: "2026-12-01 08:00:00" },
      { id: "t2", url: "tipcars:firma:2222", feed_stamp: "2026-12-01 08:00:00" },
      { id: "t3", url: "tipcars:firma:3333", feed_stamp: null },
      { id: "t4", url: "tipcars:firma:4444", feed_stamp: "2026-12-01 08:00:00" },
    ];
    const rpcs: Array<{ name: string; args: Record<string, unknown> }> = [];
    const requests: string[] = [];
    const query = (table: string) => {
      const ops: string[] = [];
      const proxy: unknown = new Proxy({}, { get: (_, prop: string) => prop === "then"
        ? (resolve: (value: unknown) => void) => resolve({ data: ops.includes("select") ? (table === "aggregator_targets" ? targets : []) : null, error: null })
        : () => { ops.push(prop); return proxy; } });
      return proxy;
    };
    const db = { from: query, rpc: (name: string, args: Record<string, unknown>) => { rpcs.push({ name, args }); return Promise.resolve({ data: name === "aggregator_ingest" ? 1 : name === "aggregator_close_feed" ? 2 : null, error: null }); } };
    const answers: Record<string, string> = {
      "inzerce_xml_firmy.php": doc(["1111", "2222", "3333", "4444"].map((code) => `<firma><licence>${code}</licence></firma>`).join("")),
      "inzerce_xml_cas.php": doc(`<firma><client>1111</client><cas>2026-12-01 08:00:00</cas></firma><firma><client>2222</client><cas>2026-12-19 10:00:00</cas></firma><firma><client>3333</client><cas>2026-12-19 11:00:00</cas></firma><firma><client>4444</client><chyba>Nemate povoleni</chyba></firma>`),
      "F=2222": doc(firm("2222", car({}))),
      "F=3333": doc(firm("3333", car({}))).replace("</ebm>", ""),
    };
    vi.stubGlobal("fetch", vi.fn(async (input: string) => {
      const url = new URL(input);
      requests.push(`${url.pathname}?${url.searchParams.get("F") ?? ""}`);
      const body = url.pathname === "/inzerce_xml.php" ? answers[`F=${url.searchParams.get("F")}`] : answers[url.pathname.slice(1)];
      return new Response(body ?? "", { status: 200 });
    }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const status = await runTipcars(db as never, "source-1", "003acx");

    expect(requests).toEqual(["/inzerce_xml_firmy.php?", "/inzerce_xml_cas.php?1111;2222;3333;4444", "/inzerce_xml.php?2222", "/inzerce_xml.php?3333"]);
    expect(rpcs.find((call) => call.name === "aggregator_confirm_feeds")?.args).toEqual({ p_source_id: "source-1", p_prefixes: ["1111-"] });
    expect(rpcs.filter((call) => call.name === "aggregator_close_feed").map((call) => call.args)).toEqual([{ p_source_id: "source-1", p_prefix: "2222-", p_present: ["2222-0105-20261102"] }]);
    expect(status).toContain("Zkontrolováno 4 prodejců, staženo 1 změněných nabídek: 1 inzerátů (1 nových), zmizelo 2");
    expect(status).not.toContain("003acx");
  });
});
