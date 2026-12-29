/** Versioned integer cursor: segment + binary price subdivision + local offset. */
const VERSION = 1_000_000_000;
const SEGMENT_STRIDE = 10_000_000;
const NODE_STRIDE = 10_000;
export const MIN_LISTING_PRICE_CZK = 80_000;
export const SAUTO_PAGE_SIZE = 200;
export const SAUTO_SPLIT_THRESHOLD = 9_500;
export type SautoPriceBand = { from: number | null; to: number | null };
export type SautoSegment = SautoPriceBand & { brand: string | null };
export const SAUTO_PRIORITY_BRANDS = ["skoda", "volkswagen", "ford", "hyundai", "audi", "bmw", "mercedes-benz", "kia", "toyota", "peugeot"];

export const SAUTO_PRICE_BANDS: SautoPriceBand[] = [
  { from: MIN_LISTING_PRICE_CZK, to: 89_999 },
  { from: 90_000, to: 119_999 },
  { from: 120_000, to: 149_999 },
  { from: 150_000, to: 179_999 },
  { from: 180_000, to: 209_999 },
  { from: 210_000, to: 239_999 },
  { from: 240_000, to: 269_999 },
  { from: 270_000, to: 299_999 },
  { from: 300_000, to: 349_999 },
  { from: 350_000, to: 399_999 },
  { from: 400_000, to: 449_999 },
  { from: 450_000, to: 499_999 },
  { from: 500_000, to: 549_999 },
  { from: 550_000, to: 599_999 },
  { from: 600_000, to: 699_999 },
  { from: 700_000, to: 799_999 },
  { from: 800_000, to: 899_999 },
  { from: 900_000, to: 999_999 },
  { from: 1_000_000, to: 1_199_999 },
  { from: 1_200_000, to: 1_499_999 },
  { from: 1_500_000, to: 1_999_999 },
  { from: 2_000_000, to: 2_999_999 },
  { from: 3_000_000, to: null },
];


const PRIORITY_BANDS: SautoPriceBand[] = [
  { from: MIN_LISTING_PRICE_CZK, to: 299_999 }, { from: 300_000, to: 599_999 },
  { from: 600_000, to: 999_999 }, { from: 1_000_000, to: null },
];
// Broad priority partitions fill pages; the general pass covers every other make too.
export const SAUTO_SEGMENTS: SautoSegment[] = [
  ...SAUTO_PRIORITY_BRANDS.flatMap((brand) => PRIORITY_BANDS.map((band) => ({ ...band, brand }))),
  ...SAUTO_PRICE_BANDS.map((band) => ({ ...band, brand: null })),
];
type Position = { segment: number; node: number; offset: number };
function encode(p: Position): number { return VERSION + p.segment * SEGMENT_STRIDE + p.node * NODE_STRIDE + p.offset; }
function decode(cursor: number): Position {
  // A new minimum-price partition restarts older cursors once; eligible stored cars stay intact.
  if (!Number.isSafeInteger(cursor) || cursor < VERSION) return { segment: 0, node: 1, offset: 0 };
  const value = cursor - VERSION;
  const segment = Math.floor(value / SEGMENT_STRIDE);
  const node = Math.floor((value % SEGMENT_STRIDE) / NODE_STRIDE);
  const offset = value % NODE_STRIDE;
  if (segment >= SAUTO_SEGMENTS.length || node < 1 || node > 511 || offset > 9_800 || offset % SAUTO_PAGE_SIZE) return { segment: 0, node: 1, offset: 0 };
  return { segment, node, offset };
}
function midpoint(band: SautoPriceBand): number {
  const from = band.from ?? 0;
  return band.to === null ? Math.max(from * 2, from + 1_000_000) - 1 : Math.floor((from + band.to) / 2);
}
export function sautoSmartPlan(cursor: number): { cursor: number; offset: number; band: SautoSegment } {
  const p = decode(cursor);
  let band = { ...SAUTO_SEGMENTS[p.segment]! };
  for (const step of p.node.toString(2).slice(1)) {
    const middle = midpoint(band);
    band = step === "0" ? { ...band, to: middle } : { ...band, from: middle + 1 };
  }
  return { cursor: encode(p), offset: p.offset, band };
}
function successor(p: Position): number {
  let node = p.node;
  while (node > 1 && node % 2 === 1) node = Math.floor(node / 2);
  return node === 1 ? encode({ segment: (p.segment + 1) % SAUTO_SEGMENTS.length, node: 1, offset: 0 })
    : encode({ ...p, node: node + 1, offset: 0 });
}
/** Failures retry the same page; dense segments split before reaching the forbidden offset. */
export function nextSautoSmartCursor(cursor: number, total: number | null): number {
  const p = decode(cursor);
  if (total === null) return encode(p);
  const { band } = sautoSmartPlan(cursor);
  const canSplit = p.node < 256 && (band.to === null || (band.from ?? 0) < band.to);
  if (total >= SAUTO_SPLIT_THRESHOLD && canSplit) return encode({ ...p, node: p.node * 2, offset: 0 });
  if (p.offset + SAUTO_PAGE_SIZE >= total) return successor(p);
  // Do not silently skip a still-overfull leaf at the ceiling.
  if (p.offset >= 9_800) throw new Error("Sauto segment still exceeds the public offset limit");
  return encode({ ...p, offset: p.offset + SAUTO_PAGE_SIZE });
}

/** One fresh page, then spend every remaining request on the resumable coverage queue. */
export async function crawlSautoPages<T>(cursor: number, budget: number, read: (offset: number, band?: SautoSegment) => Promise<{ total: number; rows: T[] } | null>): Promise<{ cursor: number; rows: T[]; requests: number; failures: number; coveragePages: number }> {
  const rows: T[] = [];
  let requests = 1;
  let failures = 0;
  let coveragePages = 0;
  const fresh = await read(0);
  if (fresh) rows.push(...fresh.rows); else failures++;
  let next = sautoSmartPlan(cursor).cursor;
  while (requests < budget) {
    const plan = sautoSmartPlan(next);
    const page = await read(plan.offset, plan.band);
    requests++;
    if (!page) { failures++; break; }
    if (page.total > plan.offset && !page.rows.length) { failures++; break; }
    rows.push(...page.rows);
    coveragePages++;
    next = nextSautoSmartCursor(next, page.total);
  }
  return { cursor: next, rows, requests, failures, coveragePages };
}
