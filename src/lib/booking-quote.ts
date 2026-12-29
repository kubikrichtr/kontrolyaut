type Quote = { ok: boolean; postalCode?: string; totalPrice?: number; travelPrice?: number; distanceKm?: number; city?: string; error?: string };

/** A selected town wins while its postal code is unchanged; manual postal edits use the postal quote. */
export function bookingQuote(postalCode: string, placeId: string, city: Quote | undefined, postal: Quote | undefined): Quote | undefined {
  if (placeId && !placeId.startsWith("psc:") && city?.ok && city.postalCode?.replace(/\s/g, "") === postalCode) return city;
  return postal;
}