import { useState, type FormEvent } from "react";
import { createFileRoute, useHydrated, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { CalendarDays, Car, ClipboardCheck, ExternalLink, Fuel, Gauge, MapPin, Search, Settings2, Sparkles, TrendingDown } from "lucide-react";
import { ListingAnalyzer } from "@/components/site/ListingAnalyzer";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { BookingForm } from "@/components/site/BookingSection";
import { aggregatorAnalysisText, aggregatorBookingVehicle } from "@/lib/aggregator-analysis";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FUELS, PAGE_SIZE, TRANSMISSIONS, daysOnMarket, formatDays, priceTimeline, removalWindowDays, type AggregatorListing } from "@/lib/aggregator";
import { getAggregatorOverview, searchAggregator } from "@/lib/aggregator.functions";

type SearchState = {
  q?: string; brand?: string; model?: string; fuel?: string; transmission?: string;
  yearFrom?: number; yearTo?: number; priceFrom?: number; priceTo?: number;
  kmFrom?: number; kmTo?: number; powerFrom?: number; powerTo?: number;
  status?: string; sort?: string; page?: number;
};

const TEXT_KEYS = ["q", "brand", "model", "fuel", "transmission", "status", "sort"] as const;
const NUMBER_KEYS = ["yearFrom", "yearTo", "priceFrom", "priceTo", "kmFrom", "kmTo", "powerFrom", "powerTo", "page"] as const;
const ALL = "__all";

function readSearch(search: Record<string, unknown>): SearchState {
  const state: SearchState = {};
  for (const key of TEXT_KEYS) {
    const value = search[key];
    if (typeof value === "string" && value.trim()) state[key] = value.trim().slice(0, 80);
    else if (typeof value === "number") state[key] = String(value);
  }
  for (const key of NUMBER_KEYS) {
    const value = Number(search[key]);
    if (search[key] !== undefined && search[key] !== "" && Number.isFinite(value) && value >= 0) state[key] = Math.trunc(value);
  }
  return state;
}

const overviewOptions = queryOptions({ queryKey: ["aggregator", "overview"], queryFn: () => getAggregatorOverview() });
const resultsOptions = (search: SearchState) => queryOptions({ queryKey: ["aggregator", "results", search], queryFn: () => searchAggregator({ data: search }) });

export const Route = createFileRoute("/srovnavac")({
  validateSearch: readSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    await Promise.all([context.queryClient.ensureQueryData(overviewOptions), context.queryClient.ensureQueryData(resultsOptions(deps))]);
  },
  head: () => ({
    meta: [
      { title: "Srovnávač inzerátů ojetých vozů (pilotní verze) | KontrolyAut" },
      { name: "description", content: "Pilotní vyhledávání inzerátů ojetých vozů z autobazarů na jednom místě s přehledem cen a doby prodeje." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Srovnávač inzerátů ojetých vozů (pilotní verze)" },
      { property: "og:description", content: "Inzeráty z autobazarů na jednom místě s přehledem cen a doby prodeje." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AggregatorPage,
  errorComponent: AggregatorError,
  notFoundComponent: () => <div className="mx-auto max-w-3xl px-4 py-24 text-center">Stránka nebyla nalezena.</div>,
});

function AggregatorError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-3xl px-4 py-24 text-center">
      <h1 className="text-2xl font-bold">Srovnávač se nepodařilo načíst</h1>
      <button type="button" className="btn-primary mt-6" onClick={() => { void router.invalidate(); reset(); }}>Zkusit znovu</button>
    </div>
  );
}

const czk = (value: number | null) => (value == null ? "—" : `${value.toLocaleString("cs-CZ")} Kč`);
const day = (value: string) => new Date(value).toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric", year: "numeric", timeZone: "Europe/Prague" });
const dateTime = (value: string | null) => (value ? new Date(value).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Prague" }) : "zatím neproběhlo");

function AggregatorPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: overview } = useSuspenseQuery(overviewOptions);
  const { data: results } = useSuspenseQuery(resultsOptions(search));
  const [selectedListing, setSelectedListing] = useState<AggregatorListing | null>(null);
  const [bookingListing, setBookingListing] = useState<AggregatorListing | null>(null);
  const [draft, setDraft] = useState(() => ({
    q: search.q ?? "", yearFrom: String(search.yearFrom ?? ""), yearTo: String(search.yearTo ?? ""),
    priceFrom: String(search.priceFrom ?? ""), priceTo: String(search.priceTo ?? ""),
    kmFrom: String(search.kmFrom ?? ""), kmTo: String(search.kmTo ?? ""),
    powerFrom: String(search.powerFrom ?? ""), powerTo: String(search.powerTo ?? ""),
  }));

  const update = (patch: SearchState, drop: Array<keyof SearchState> = []) => {
    void navigate({ to: ".", search: (prev) => {
      const next: SearchState = { ...prev, ...patch };
      for (const key of [...drop, "page" as const]) delete next[key];
      if (patch.page && patch.page > 1) next.page = patch.page;
      return next;
    } });
  };
  const select = (key: "brand" | "model" | "fuel" | "transmission" | "status" | "sort", value: string) =>
    value === ALL ? update({}, key === "brand" ? ["brand", "model"] : [key]) : update({ [key]: value }, key === "brand" ? ["model"] : []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const patch: SearchState = {};
    const drop: Array<keyof SearchState> = [];
    if (draft.q.trim()) patch.q = draft.q.trim(); else drop.push("q");
    for (const key of ["yearFrom", "yearTo", "priceFrom", "priceTo", "kmFrom", "kmTo", "powerFrom", "powerTo"] as const) {
      const value = Number(draft[key]);
      if (draft[key].trim() && Number.isFinite(value) && value >= 0) patch[key] = Math.trunc(value); else drop.push(key);
    }
    update(patch, drop);
  };

  const brands = [...new Set(overview.facets.map((facet) => facet.brand))].sort((a, b) => a.localeCompare(b, "cs"));
  const models = overview.facets.filter((facet) => facet.brand === search.brand && facet.model).map((facet) => facet.model as string);
  const page = search.page ?? 1;
  const pages = Math.max(1, Math.ceil(results.total / PAGE_SIZE));
  const scope = [search.brand, search.model].filter(Boolean).join(" ") || "všechny vozy";
  const removed = search.status === "removed";
  const now = new Date();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <p className="inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">Pilotní verze</p>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Srovnávač inzerátů ojetých vozů</h1>
      <p className="mt-2 max-w-3xl text-muted-foreground">Inzeráty ze sledovaných autobazarů na jednom místě. U každého sledujeme cenu a dobu, po kterou je v nabídce.</p>

      <section aria-label="Přehled trhu" className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={`Aktuálně v nabídce — ${scope}`} value={results.stats.activeCount.toLocaleString("cs-CZ")} />
        <Stat label="Průměrná inzerovaná cena" value={czk(results.stats.averagePrice)} hint={`Medián (běžná cena): ${czk(results.stats.medianPrice)}`} />
        <Stat label="Průměrná doba prodeje" value={results.stats.averageDays == null ? "zatím málo dat" : formatDays(results.stats.averageDays)} hint={`Medián: ${results.stats.medianDays == null ? "zatím málo dat" : formatDays(results.stats.medianDays)} · zmizelých inzerátů: ${results.stats.removedCount.toLocaleString("cs-CZ")}`} />
        <Stat label="Obvyklá poslední cena stažených" value={results.stats.medianRemovedPrice == null ? "zatím málo dat" : czk(results.stats.medianRemovedPrice)} />
      </section>
      <p className="mt-3 text-xs text-muted-foreground">Po výběru značky a modelu se průměr i medián přepočítají jen za vybraný typ vozu. Doba prodeje se počítá ze skutečných dat: od data zveřejnění, které uvádí inzerát, do jeho zmizení ze zdrojového webu. Zmizení zjišťujeme opakovanou kontrolou, proto u každého vozu uvádíme, mezi kterými dvěma kontrolami k němu došlo. Zaplacenou cenu inzerát neuvádí.</p>

      <form onSubmit={submit} className="mt-8 rounded-2xl border bg-card p-5 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Hledat v názvu" id="agg-q"><Input id="agg-q" value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} placeholder="např. Octavia Combi" maxLength={80} /></Field>
          <Pick label="Značka" value={search.brand} onChange={(value) => select("brand", value)} options={brands} all="Všechny značky" />
          <Pick label="Model" value={search.model} onChange={(value) => select("model", value)} options={models} all={search.brand ? "Všechny modely" : "Nejdřív vyberte značku"} disabled={!models.length} />
          <Pick label="Palivo" value={search.fuel} onChange={(value) => select("fuel", value)} options={[...FUELS]} all="Jakékoli palivo" />
          <Pick label="Převodovka" value={search.transmission} onChange={(value) => select("transmission", value)} options={[...TRANSMISSIONS]} all="Jakákoli" />
          <Field label="Rok od" id="agg-year-from"><Input id="agg-year-from" inputMode="numeric" placeholder="např. 2018" value={draft.yearFrom} onChange={(event) => setDraft({ ...draft, yearFrom: event.target.value })} /></Field>
          <Field label="Rok do" id="agg-year-to"><Input id="agg-year-to" inputMode="numeric" placeholder="např. 2022" value={draft.yearTo} onChange={(event) => setDraft({ ...draft, yearTo: event.target.value })} /></Field>
          <Field label="Nájezd od (km)" id="agg-km-from"><Input id="agg-km-from" inputMode="numeric" placeholder="např. 50000" value={draft.kmFrom} onChange={(event) => setDraft({ ...draft, kmFrom: event.target.value })} /></Field>
          <Field label="Nájezd do (km)" id="agg-km"><Input id="agg-km" inputMode="numeric" placeholder="např. 150000" value={draft.kmTo} onChange={(event) => setDraft({ ...draft, kmTo: event.target.value })} /></Field>
          <Field label="Výkon motoru od (kW)" id="agg-power-from"><Input id="agg-power-from" inputMode="numeric" placeholder="např. 80" value={draft.powerFrom} onChange={(event) => setDraft({ ...draft, powerFrom: event.target.value })} /></Field>
          <Field label="Výkon motoru do (kW)" id="agg-power-to"><Input id="agg-power-to" inputMode="numeric" placeholder="např. 150" value={draft.powerTo} onChange={(event) => setDraft({ ...draft, powerTo: event.target.value })} /></Field>
          <Field label="Cena od (Kč)" id="agg-price-from"><Input id="agg-price-from" inputMode="numeric" value={draft.priceFrom} onChange={(event) => setDraft({ ...draft, priceFrom: event.target.value })} /></Field>
          <Field label="Cena do (Kč)" id="agg-price-to"><Input id="agg-price-to" inputMode="numeric" value={draft.priceTo} onChange={(event) => setDraft({ ...draft, priceTo: event.target.value })} /></Field>
          <Pick label="Stav inzerátu" value={removed ? "removed" : "active"} onChange={(value) => select("status", value)} options={["active", "removed"]} labels={{ active: "V nabídce", removed: "Stažené (pravděpodobně prodané)" }} />
          <Pick label="Řazení" value={search.sort ?? "newest"} onChange={(value) => select("sort", value)} options={["newest", "price_asc", "price_desc", "km_asc"]} labels={{ newest: "Nejnovější", price_asc: "Nejlevnější", price_desc: "Nejdražší", km_asc: "Nejnižší nájezd" }} />
        </div>
        <button type="submit" className="btn-primary mt-5 inline-flex items-center gap-2"><Search className="h-4 w-4" aria-hidden />Hledat</button>
      </form>

      <h2 className="mt-10 text-xl font-bold" data-testid="agg-total">{results.total.toLocaleString("cs-CZ")} {removed ? "stažených inzerátů" : "inzerátů v nabídce"}</h2>
      {results.listings.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed p-8 text-center text-muted-foreground">Žádný inzerát neodpovídá zadání. Zkuste filtr uvolnit.</p>
      ) : (
        <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {results.listings.map((listing) => <ListingCard key={listing.id} listing={listing} now={now} onAnalyze={() => setSelectedListing(listing)} onBook={() => setBookingListing(listing)} />)}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Stránkování" className="mt-8 flex items-center justify-center gap-4">
          <button type="button" className="btn-outline" disabled={page <= 1} onClick={() => update({ page: page - 1 })}>Předchozí</button>
          <span className="text-sm text-muted-foreground">Strana {page} z {pages}</span>
          <button type="button" className="btn-outline" disabled={page >= pages} onClick={() => update({ page: page + 1 })}>Další</button>
        </nav>
      )}

      <section className="mt-12 rounded-2xl bg-muted/50 p-5 text-sm">
        <h2 className="font-semibold">Sledované zdroje</h2>
        <ul className="mt-2 space-y-1 text-muted-foreground">
          {overview.sources.length === 0 && <li>Zatím žádný zdroj; první načtení proběhne do hodiny.</li>}
          {overview.sources.map((source) => (
            <li key={source.url}><span className="font-medium text-foreground">{source.name}</span> ({source.url}) — poslední načtení: {dateTime(source.last_run_at)}{source.last_status ? `, ${source.last_status}` : ""}</li>
          ))}
        </ul>
      </section>
      <Dialog open={selectedListing !== null} onOpenChange={(open) => { if (!open) setSelectedListing(null); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-3xl overflow-y-auto rounded-2xl">
          <DialogTitle className="pr-8">AI kontrola inzerátu</DialogTitle>
          <DialogDescription>
            {selectedListing?.title}. Předvyplnili jsme dostupné údaje a úryvek z výpisu. Pro úplnější kontrolu doplňte celý text nebo přepněte na odkaz. Analýza začne až po zadání e-mailu a souhlasu.
          </DialogDescription>
          {selectedListing && <ListingAnalyzer key={selectedListing.id} compact initialText={aggregatorAnalysisText(selectedListing)} initialUrl={/^https:\/\/[^/]+\/?$/.test(selectedListing.url) ? "" : selectedListing.url} />}
        </DialogContent>
      </Dialog>
      <Dialog open={bookingListing !== null} onOpenChange={(open) => { if (!open) setBookingListing(null); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-3xl overflow-y-auto rounded-2xl">
          <DialogTitle className="pr-8">Objednat kontrolu technikem</DialogTitle>
          <DialogDescription>
            {bookingListing?.title}. Nezávislý technik vůz před koupí prohlédne na místě a pošle vám report s fotodokumentací. Ozveme se do 24 hodin a potvrdíme termín.
          </DialogDescription>
          {bookingListing && <BookingForm key={bookingListing.id} compact vehicle={aggregatorBookingVehicle(bookingListing)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-extrabold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

function Pick({ label, value, onChange, options, all, labels, disabled }: { label: string; value: string | undefined; onChange: (value: string) => void; options: string[]; all?: string; labels?: Record<string, string>; disabled?: boolean }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label>{label}</Label>
      <Select value={value ?? ALL} onValueChange={onChange} disabled={disabled ?? false}>
        <SelectTrigger aria-label={label} className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          {all && <SelectItem value={ALL}>{all}</SelectItem>}
          {options.map((option) => <SelectItem key={option} value={option}>{labels?.[option] ?? option}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function ListingCard({ listing, now, onAnalyze, onBook }: { listing: AggregatorListing; now: Date; onAnalyze: () => void; onBook: () => void }) {
  const hydrated = useHydrated();
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const days = daysOnMarket(listing, now);
  const window = removalWindowDays(listing);
  const steps = priceTimeline(listing.price_history);
  const shown = steps.slice(-5);
  const drop = listing.first_price_czk && listing.price_czk && listing.price_czk < listing.first_price_czk ? listing.first_price_czk - listing.price_czk : 0;
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted" data-testid="agg-photo">
        {listing.image_url && failedImage !== listing.image_url
          ? <img ref={(image) => { if (image?.complete && image.naturalWidth === 0) setFailedImage(listing.image_url); }} src={listing.image_url} alt={`Fotografie vozu ${listing.title}`} width={480} height={360} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailedImage(listing.image_url)} className="h-full w-full object-cover" />
          : <div className="flex h-full flex-col items-center justify-center gap-2 text-muted-foreground"><Car className="h-10 w-10" aria-hidden /><span className="text-sm">Fotografie není dostupná</span></div>}
      </div>
      <div className="p-4">
        <div className="min-w-0">
          <h3 className="line-clamp-2 font-semibold leading-snug">{listing.title}</h3>
          <p className="mt-2 text-xl font-extrabold text-primary">{listing.price_czk == null ? "Cena v inzerátu" : czk(listing.price_czk)}</p>
          {drop > 0 && <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><TrendingDown className="h-3.5 w-3.5" aria-hidden />zlevněno o {czk(drop)}</p>}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t px-4 py-3 text-sm text-muted-foreground">
        <Fact icon={<CalendarDays className="h-4 w-4" aria-hidden />} term="Rok">{listing.year ?? "neuvedeno"}</Fact>
        <Fact icon={<Gauge className="h-4 w-4" aria-hidden />} term="Nájezd">{listing.mileage_km == null ? "neuvedeno" : `${listing.mileage_km.toLocaleString("cs-CZ")} km`}</Fact>
        <Fact icon={<Fuel className="h-4 w-4" aria-hidden />} term="Palivo">{[listing.fuel, listing.power_kw ? `${listing.power_kw} kW` : null].filter(Boolean).join(", ") || "neuvedeno"}</Fact>
        <Fact icon={<Settings2 className="h-4 w-4" aria-hidden />} term="Převodovka">{listing.transmission ?? "neuvedeno"}</Fact>
        <Fact icon={<MapPin className="h-4 w-4" aria-hidden />} term="Lokalita">{listing.locality ?? "neuvedeno"}</Fact>
        <Fact icon={<CalendarDays className="h-4 w-4" aria-hidden />} term={listing.removed_at ? "Bylo v nabídce" : "V nabídce"}>{formatDays(days)}</Fact>
      </dl>
      <div className="border-t px-4 py-3 text-sm" data-testid="agg-history">
        <h4 className="text-xs font-semibold text-muted-foreground">Vývoj ceny</h4>
        {steps.length === 0 ? (
          <p className="mt-1 text-muted-foreground">Inzerát cenu neuvádí.</p>
        ) : (
          <ol className="mt-1 space-y-1">
            {steps.length > shown.length && <li className="text-xs text-muted-foreground">Starší změny: {steps.length - shown.length}</li>}
            {shown.map((step) => (
              <li key={step.recorded_at} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-3">
                <span className="text-muted-foreground">{day(step.recorded_at)}</span>
                <span className="font-medium">{czk(step.price_czk)}</span>
                <span className={step.change == null ? "text-xs text-muted-foreground" : step.change < 0 ? "text-xs font-medium text-emerald-700" : "text-xs font-medium text-destructive"}>
                  {step.change == null ? "první cena" : `${step.change < 0 ? "−" : "+"}${czk(Math.abs(step.change))}`}
                </span>
              </li>
            ))}
          </ol>
        )}
        {steps.length === 1 && <p className="mt-1 text-xs text-muted-foreground">Od prvního načtení beze změny.</p>}
        <p className="mt-2 text-xs text-muted-foreground">
          {listing.removed_at
            ? `Zveřejněno ${day(listing.posted_on ?? listing.first_seen_at)}, zmizelo ${window === 0 || !listing.removal_detected_at ? day(listing.removed_at) : `mezi ${day(listing.last_confirmed_at)} a ${day(listing.removal_detected_at)}`} — prodej trval přibližně ${formatDays(days)}.`
            : `Zveřejněno ${day(listing.posted_on ?? listing.first_seen_at)}, v nabídce ${formatDays(days)}; naposledy ověřeno ${day(listing.last_confirmed_at)}${listing.price_checked_at ? `, cena ověřena ${day(listing.price_checked_at)}` : ""}.`}
        </p>
      </div>
      <div className="mt-auto space-y-2 border-t px-4 py-3">
        {!listing.removed_at && <Button type="button" className="w-full gap-2" disabled={!hydrated} onClick={onBook}><ClipboardCheck className="h-4 w-4" aria-hidden />Objednat kontrolu technikem</Button>}
        <Button type="button" variant="outline" className="w-full gap-2" disabled={!hydrated} onClick={onAnalyze}><Sparkles className="h-4 w-4" aria-hidden />AI kontrola inzerátu</Button>
      </div>
      <a href={listing.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center justify-center gap-2 border-t px-4 py-3 text-sm font-semibold text-primary hover:bg-muted">
        {/^https:\/\/[^/]+\/?$/.test(listing.url) ? "Nabídka z webu" : listing.removed_at ? "Původní inzerát" : "Otevřít inzerát"} — {listing.source_name}<ExternalLink className="h-4 w-4" aria-hidden />
      </a>
    </li>
  );
}

function Fact({ icon, term, children }: { icon: React.ReactNode; term: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="shrink-0">{icon}</span>
      <dt className="sr-only">{term}</dt>
      <dd className="truncate">{children}</dd>
    </div>
  );
}
