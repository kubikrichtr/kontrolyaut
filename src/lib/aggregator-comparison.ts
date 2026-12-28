export const MAX_COMPARISON_CARS = 3;

/** Keep selected cars across result changes; IDs, not titles, identify ads. */
export function toggleComparison<T extends { id: string }>(selected: T[], listing: T): T[] {
  if (selected.some((car) => car.id === listing.id)) return selected.filter((car) => car.id !== listing.id);
  return selected.length < MAX_COMPARISON_CARS ? [...selected, listing] : selected;
}

export function canCompare(selected: { id: string }[]): boolean {
  return selected.length >= 2 && selected.length <= MAX_COMPARISON_CARS;
}