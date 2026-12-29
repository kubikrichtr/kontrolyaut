import { describe, expect, it } from "vitest";
import { bookingQuote } from "./booking-quote";

describe("cena pro místo kontroly", () => {
  const selected = { ok: true, postalCode: "123 45", city: "Vybraná obec", totalPrice: 4200 };
  const postal = { ok: true, city: "Jiná obec se stejným PSČ", totalPrice: 4000 };
  it("použije cenu vybrané obce, i když stejné PSČ sdílí jiná obec", () => {
    expect(bookingQuote("12345", "city:1", selected, postal)?.totalPrice).toBe(4200);
  });
  it("po ruční změně PSČ použije poštovní výpočet", () => {
    expect(bookingQuote("54321", "city:1", selected, postal)?.totalPrice).toBe(4000);
  });
  it("bez vybrané obce použije poštovní výpočet", () => {
    expect(bookingQuote("12345", "", selected, postal)?.totalPrice).toBe(4000);
  });
});