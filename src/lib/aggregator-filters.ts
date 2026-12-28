export type SearchState = {
  q?: string; brand?: string; model?: string; fuel?: string; transmission?: string;
  yearFrom?: number; yearTo?: number; priceFrom?: number; priceTo?: number;
  kmFrom?: number; kmTo?: number; powerFrom?: number; powerTo?: number;
  status?: string; sort?: string; page?: number;
};

export const FILTER_LABELS = {
  q: "Hledat", brand: "Značka", model: "Model", priceTo: "Cena do", yearFrom: "Rok od",
  priceFrom: "Cena od", yearTo: "Rok do", kmFrom: "Nájezd od", kmTo: "Nájezd do",
  powerFrom: "Výkon od", powerTo: "Výkon do", fuel: "Palivo", transmission: "Převodovka", status: "Stav inzerátu",
} as const;
export type FilterKey = keyof typeof FILTER_LABELS;
export const ADVANCED_FILTERS: FilterKey[] = ["priceFrom", "yearTo", "kmFrom", "kmTo", "powerFrom", "powerTo", "fuel", "transmission", "status"];

export function activeFilters(search: SearchState) {
  return (Object.keys(FILTER_LABELS) as FilterKey[]).flatMap((key) => {
    const value = search[key];
    if (value === undefined || value === "" || (key === "status" && value !== "removed")) return [];
    const unit = key.startsWith("price") ? " Kč" : key.startsWith("km") ? " km" : key.startsWith("power") ? " kW" : "";
    const text = key === "status" ? "Stažené" : typeof value === "number" ? value.toLocaleString("cs-CZ") + unit : value;
    return [{ key, label: `${FILTER_LABELS[key]}: ${text}` }];
  });
}

export function removeFilter(search: SearchState, key: FilterKey): SearchState {
  const next = { ...search };
  delete next[key];
  delete next.page;
  if (key === "brand") delete next.model;
  return next;
}

export function clearFilters(search: SearchState): SearchState {
  return search.sort ? { sort: search.sort } : {};
}
