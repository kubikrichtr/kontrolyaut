import { describe, expect, it } from "vitest";
import { annoncePreviewPhoto, listingPreviewPhotos } from "./aggregator-annonce-photo";

const thumbnail = "https://static.annonce.cz/attachment/201/402/292/782221537_782221541.jpg?Seat-Leon";
const original = "https://static.annonce.cz/attachment/201/402/292/782221537.jpg";
describe("fotografie Annonce v náhledu", () => {
  it("použije originál stejné přílohy a zachová náhled pro případ chyby", () => {
    expect(annoncePreviewPhoto(thumbnail)).toBe(original);
    expect(listingPreviewPhotos(thumbnail)).toEqual([original, thumbnail]);
  });
  it("originál neopakuje a chybějící fotografii nevymýšlí", () => {
    expect(listingPreviewPhotos(original)).toEqual([original]);
    expect(listingPreviewPhotos(null)).toEqual([]);
  });
  it("nemění fotografie ostatních zdrojů ani neznámé adresy", () => {
    for (const url of ["https://www.bazos.cz/img/1.jpg", "https://static.annonce.cz/unknown/1_2.jpg", thumbnail.replace("static.annonce.cz", "static.annonce.cz.evil.test")]) {
      expect(annoncePreviewPhoto(url)).toBeNull();
      expect(listingPreviewPhotos(url)).toEqual([url]);
    }
  });
  it("nepřepisuje nepovolené adresy a nedovolí změnu hostitele", () => {
    for (const url of ["invalid", thumbnail.replace("https:", "http:"), thumbnail.replace("static.annonce.cz", "user@static.annonce.cz"), thumbnail.replace("static.annonce.cz", "static.annonce.cz:8080")]) expect(annoncePreviewPhoto(url)).toBeNull();
  });
});