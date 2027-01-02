import { BookingLink } from "@/components/site/BookingLink";
import { useState, type FormEvent } from "react";
import { createFileRoute, useHydrated, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BarChart3, CalendarDays, Car, ChevronDown, ClipboardCheck, CopyPlus, ExternalLink, Fuel, Gauge, MapPin, Search, Settings2, Sparkles, TrendingDown, TriangleAlert, X } from "lucide-react";
import { ListingAnalyzer } from "@/components/site/ListingAnalyzer";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { BookingForm } from "@/components/site/BookingSection";
import { aggregatorAnalysisText, aggregatorBookingVehicle } from "@/lib/aggregator-analysis";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FUELS, PAGE_SIZE, TRANSMISSIONS, daysOnMarket, formatDays, priceDifferencePercent, priceTimeline, removalWindowDays, similarSearch, typeBenchmark, TYPE_MIN_SAMPLE, type AggregatorListing, type TypePrices } from "@/lib/aggregator";
import { getAggregatorOverview, getAggregatorRecommendations, getAggregatorTypePrices, searchAggregator } from "@/lib/aggregator.functions";

import { activeFilters, ADVANCED_FILTERS, clearFilters, removeFilter, type SearchState } from "@/lib/aggregator-filters";
import { canCompare, MAX_COMPARISON_CARS, toggleComparison } from "@/lib/aggregator-comparison";
import { listingCardHighlights } from "@/lib/aggregator-card";
import { listingPreviewPhotos } from "@/lib/aggregator-annonce-photo";
import { formatDayKeyCz, recommendationCategory } from "@/lib/aggregator-recommendations";
import { MIN_LISTING_PRICE_CZK } from "@/lib/aggregator-sauto";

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
const recommendationsOptions = (search: SearchState) => {
  const category = recommendationCategory(search);
  return queryOptions({ queryKey: ["aggregator", "recommendations", category], queryFn: () => getAggregatorRecommendations({ data: category }), staleTime: 60_000 });
};

const PAGE_URL = "https://kontrolyaut.cz/srovnavac";
const SEO_TITLE = "Srovnávač ojetých aut: ceny a doba prodeje | KontrolyAut";
const SEO_DESCRIPTION = "Inzeráty ojetých aut z českých autobazarů na jednom místě. Zdarma zjistíte vývoj ceny, průměrnou cenu typu a dobu prodeje; vybraný vůz prověří nezávislý technik.";

const FAQ_ITEMS = [
  {
    question: "Odkud Srovnávač bere inzeráty a jak často se aktualizují?",
    answer: "Průběžně stahujeme nabídky osobních vozů z českých portálů Sauto.cz, Bazoš.cz, Arval, Sbazar.cz a Annonce.cz. Nové inzeráty přibývají v pravidelných dávkách a u uložených vozů opakovaně ověřujeme cenu i to, zda je inzerát stále v nabídce.",
  },
  {
    question: "Jak se počítá průměrná prodejní cena a doba prodeje?",
    answer: "Skutečnou zaplacenou cenu inzerát neuvádí, proto průměr a medián za poslední 3 měsíce počítáme z poslední inzerované ceny vozů, které z nabídky zmizely. Doba prodeje vychází ze skutečných dat: od data zveřejnění u zdroje do potvrzeného zmizení inzerátu.",
  },
  {
    question: "Jak poznám, jestli cena vybraného auta odpovídá trhu?",
    answer: "U každého vozu vidíte historii jeho ceny od prvního načtení včetně zlevnění. Tlačítkem „Průměrná cena typu“ porovnáte cenu s průměrem a mediánem stejné značky, modelu a ročníku a tlačítkem „Podobné vozy“ zobrazíte srovnatelné nabídky.",
  },
  {
    question: "Je používání Srovnávače zdarma?",
    answer: "Ano, vyhledávání, historie cen i přehled průměrných cen jsou zdarma a bez registrace. Zdarma můžete spustit i AI kontrolu textu inzerátu po zadání e-mailu a souhlasu; samotný text inzerátu se neukládá.",
  },
  {
    question: "Co dělat, když si ve Srovnávači vyberu konkrétní auto?",
    answer: "Přímo u inzerátu klikněte na „Objednat kontrolu technikem“. Nezávislý technik vůz prohlédne na místě u prodejce a do 24 hodin pošle fotografický protokol s doporučením. Základní cena kontroly je 3 790 Kč včetně DPH + doprava.",
  },
  {
    question: "Zaručuje Srovnávač, že je inzerované auto bez vad?",
    answer: "Ne. Srovnávač pracuje jen s veřejnými údaji z inzerátů, které neodhalí stočený tachometr, skrytou opravu po havárii ani technické závady. Před zaplacením zálohy nebo podpisem smlouvy proto doporučujeme osobní prověření technikem.",
  },
] as const;

export const Route = createFileRoute("/srovnavac")({
  validateSearch: readSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    await Promise.all([context.queryClient.ensureQueryData(overviewOptions), context.queryClient.ensureQueryData(resultsOptions(deps)), context.queryClient.ensureQueryData(recommendationsOptions(deps))]);
  },
  head: () => ({
    meta: [
      { title: SEO_TITLE },
      { name: "description", content: SEO_DESCRIPTION },
      { property: "og:title", content: SEO_TITLE },
      { property: "og:description", content: SEO_DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: PAGE_URL },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: SEO_TITLE },
      { name: "twitter:description", content: SEO_DESCRIPTION },
    ],
    // Every filter combination points to the one clean address, so search engines index a single page.
    links: [{ rel: "canonical", href: PAGE_URL }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "Srovnávač inzerátů ojetých vozů",
          url: PAGE_URL,
          description: SEO_DESCRIPTION,
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          inLanguage: "cs",
          offers: { "@type": "Offer", price: "0", priceCurrency: "CZK" },
          provider: { "@type": "Organization", name: "KontrolyAut", url: "https://kontrolyaut.cz/" },
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "KontrolyAut", item: "https://kontrolyaut.cz/" },
            { "@type": "ListItem", position: 2, name: "Srovnávač inzerátů ojetých vozů", item: PAGE_URL },
          ],
        }),
      },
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

function AggregatorPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: overview } = useSuspenseQuery(overviewOptions);
  const { data: results } = useSuspenseQuery(resultsOptions(search));
  const { data: recommendationData } = useSuspenseQuery(recommendationsOptions(search));
  const recommendations = recommendationData.items;
  const [selectedListing, setSelectedListing] = useState<AggregatorListing | null>(null);
  const [bookingListing, setBookingListing] = useState<AggregatorListing | null>(null);
  const [typeListing, setTypeListing] = useState<AggregatorListing | null>(null);
  const [comparison, setComparison] = useState<AggregatorListing[]>([]);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [marketOpen, setMarketOpen] = useState(false);
  const hydrated = useHydrated();
  const toggleCar = (listing: AggregatorListing) => setComparison((selected) => toggleComparison(selected, listing));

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
  const showSimilar = (listing: AggregatorListing) => {
    const similar = similarSearch(listing);
    if (!similar) return;
    setTypeListing(null);
    void navigate({ to: ".", search: () => similar }).then(() => document.getElementById("agg-results")?.scrollIntoView({ block: "start" }));
  };

  const brands = [...new Set(overview.facets.map((facet) => facet.brand))].sort((a, b) => a.localeCompare(b, "cs"));
  const page = search.page ?? 1;
  const pages = Math.max(1, Math.ceil(results.total / PAGE_SIZE));
  const scope = [search.brand, search.model].filter(Boolean).join(" ") || "všechny vozy";
  const removed = search.status === "removed";
  const now = new Date();

  return (
    <div data-comparator-page className={`mx-auto max-w-7xl overflow-x-clip px-4 py-5 sm:px-6 sm:py-10 lg:px-8 ${comparison.length ? "pb-28 sm:pb-40" : ""}`}>
      <p className="inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">Zdarma a bez registrace</p>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Srovnávač inzerátů ojetých vozů</h1>
      <p className="mt-2 hidden max-w-3xl text-muted-foreground sm:block">Ojetá auta z českých autobazarů na jednom místě. U každého vozu vidíte vývoj ceny, jak dlouho je v nabídce a za kolik se stejný typ běžně prodává — než zavoláte prodejci, víte, jestli cena sedí.</p>
      <p className="mt-2 text-sm text-muted-foreground sm:hidden">Najděte vůz, porovnejte cenu a objednejte kontrolu před koupí.</p>
      <ul className="mt-4 hidden sm:flex flex-wrap gap-x-6 gap-y-2 text-sm text-foreground/80">
        <li className="flex items-center gap-2"><TrendingDown className="h-4 w-4 text-primary" aria-hidden />Historie cen každého inzerátu</li>
        <li className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-primary" aria-hidden />AI kontrola inzerátu zdarma</li>
        <li className="flex items-center gap-2"><ClipboardCheck className="h-4 w-4 text-primary" aria-hidden />Kontrola technikem před koupí</li>
      </ul>

      <Button type="button" variant="outline" className="mt-4 w-full justify-between sm:hidden" disabled={!hydrated} aria-expanded={marketOpen} aria-controls="agg-market" onClick={() => setMarketOpen(!marketOpen)}>Přehled trhu<ChevronDown className="h-4 w-4" aria-hidden /></Button>
      <div id="agg-market" className={marketOpen ? "block" : "hidden sm:block"}>
      <section aria-label="Přehled trhu" className="mt-3 grid grid-cols-2 gap-2 sm:mt-8 sm:gap-4 lg:grid-cols-4">
        <Stat label={`Aktuálně v nabídce — ${scope}`} value={results.stats.activeCount.toLocaleString("cs-CZ")} />
        <Stat label="Průměrná inzerovaná cena" value={czk(results.stats.averagePrice)} hint={`Medián (běžná cena): ${czk(results.stats.medianPrice)}`} />
        <Stat label="Průměrná doba prodeje" value={results.stats.averageDays == null ? "zatím málo dat" : formatDays(results.stats.averageDays)} hint={`Medián: ${results.stats.medianDays == null ? "zatím málo dat" : formatDays(results.stats.medianDays)} · zmizelých inzerátů: ${results.stats.removedCount.toLocaleString("cs-CZ")}`} />
        <Stat label="Obvyklá poslední cena stažených" value={results.stats.medianRemovedPrice == null ? "zatím málo dat" : czk(results.stats.medianRemovedPrice)} />
      </section>
      <p className="mt-3 text-xs text-muted-foreground">Po výběru značky a modelu se průměr i medián přepočítají jen za vybraný typ vozu. Doba prodeje se počítá ze skutečných dat: od data zveřejnění, které uvádí inzerát, do jeho zmizení ze zdrojového webu. Zmizení zjišťujeme opakovanou kontrolou, proto u každého vozu uvádíme, mezi kterými dvěma kontrolami k němu došlo. Zaplacenou cenu inzerát neuvádí.</p>

      </div>
      <p className="mt-3 text-xs text-muted-foreground sm:mt-6 sm:text-sm">Do Srovnávače načítáme vozy od {MIN_LISTING_PRICE_CZK.toLocaleString("cs-CZ")} Kč. Nabídky bez uvedené ceny mohou zůstat v běžných výsledcích.</p>
      <AggregatorFilters key={JSON.stringify(search)} search={search} brands={brands} facets={overview.facets} onApply={(next) => { void navigate({ to: ".", search: () => next }); }} />

      <section style={{ contain: "paint" }} aria-labelledby="agg-recommendations-heading" className="mt-8 min-w-0 overflow-hidden rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="agg-recommendations-heading" className="text-xl font-bold">Doporučené vozy — {scope}</h2>
          <p className="text-xs font-medium text-muted-foreground">Denní výběr pro {formatDayKeyCz(recommendationData.dayKey)}</p>
        </div>
        <p className="mt-2 hidden text-sm text-muted-foreground sm:block">Výhodné nabídky z celé aktivní nabídky: vozy pod běžnou cenou modelu, reálně zlevněná auta a vozy s příznivým nájezdem za fér cenu. Podezřele levné inzeráty do výběru nezařazujeme; výběr se automaticky obměňuje jednou denně a řídí se jen značkou a modelem. Výhodná cena nezaručuje dobrý technický stav.</p>
        <p className="mt-2 text-xs text-muted-foreground sm:hidden">Výhodné nabídky podle ceny, slevy a nájezdu s denní obměnou. Ostatní filtry zde neplatí. Posuňte vozy do strany →</p>
        {!search.brand && <p className="mt-2 text-sm font-medium">Pro přesnější doporučení vyberte značku a model.</p>}
        {recommendations.length ? <ul aria-label="Doporučené vozy" className="mt-4 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto pb-3 sm:grid sm:gap-4 sm:overflow-visible sm:pb-0 sm:grid-cols-2 xl:grid-cols-3 [&>li]:w-[88%] [&>li]:shrink-0 [&>li]:snap-start sm:[&>li]:w-auto">
          {recommendations.map(({ listing, reason }) => <ListingCard key={listing.id} listing={listing} now={now} recommendation={reason} comparisonSelected={comparison.some((car) => car.id === listing.id)} comparisonFull={comparison.length >= MAX_COMPARISON_CARS} onCompare={() => toggleCar(listing)} onAnalyze={() => setSelectedListing(listing)} onBook={() => setBookingListing(listing)} onTypePrices={() => setTypeListing(listing)} onSimilar={() => showSimilar(listing)} />)}
        </ul> : <p className="mt-4 text-sm text-muted-foreground">V této kategorii zatím nejsou aktivní vozy s uvedenou cenou.</p>}
      </section>

      <section aria-label="Výsledky a řazení" className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-4 sm:flex sm:items-end sm:justify-between">
        <h2 id="agg-results" className="scroll-mt-24 text-xl font-bold" data-testid="agg-total">{results.total.toLocaleString("cs-CZ")} {removed ? "stažených inzerátů" : "inzerátů v nabídce"}</h2>
        <div className="w-full sm:w-64 sm:shrink-0">
          <Pick label="Řadit podle" value={search.sort ?? "newest"} onChange={(value) => select("sort", value)} options={["newest", "price_asc", "price_desc", "km_asc"]} labels={{ newest: "Nejnovější", price_asc: "Nejlevnější", price_desc: "Nejdražší", km_asc: "Nejnižší nájezd" }} />
        </div>
      </section>
      {results.listings.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed p-8 text-center text-muted-foreground">Žádný inzerát neodpovídá zadání. Zkuste filtr uvolnit.</p>
      ) : (
        <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {results.listings.map((listing) => <ListingCard key={listing.id} listing={listing} now={now} comparisonSelected={comparison.some((car) => car.id === listing.id)} comparisonFull={comparison.length >= MAX_COMPARISON_CARS} onCompare={() => toggleCar(listing)} onAnalyze={() => setSelectedListing(listing)} onBook={() => setBookingListing(listing)} onTypePrices={() => setTypeListing(listing)} onSimilar={() => showSimilar(listing)} />)}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Stránkování" className="mt-8 flex items-center justify-center gap-4">
          <button type="button" className="btn-outline" disabled={page <= 1} onClick={() => update({ page: page - 1 })}>Předchozí</button>
          <span className="text-sm text-muted-foreground">Strana {page} z {pages}</span>
          <button type="button" className="btn-outline" disabled={page >= pages} onClick={() => update({ page: page + 1 })}>Další</button>
        </nav>
      )}

      <section aria-labelledby="agg-check-heading" className="mt-12 grid gap-5 rounded-2xl border border-primary/20 bg-primary/5 p-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
        <div className="min-w-0">
          <h2 id="agg-check-heading" className="text-xl font-bold">Vybrali jste si vůz? Nechte ho před koupí prověřit</h2>
          <p className="mt-2 text-sm text-muted-foreground">Inzerát neukáže stočený tachometr, skrytou havárii ani drahou závadu. Nezávislý technik vůz prohlédne přímo u prodejce a do 24 hodin pošle report s fotografiemi a doporučením. Kontrola od 3 790 Kč + doprava — u vybraného vozu stačí kliknout na „Objednat kontrolu technikem“.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <BookingLink className="btn-primary">Objednat kontrolu vozu</BookingLink>
          <a href="/#jak-probiha" className="btn-outline">Jak kontrola probíhá</a>
        </div>
      </section>
      <section aria-labelledby="agg-faq-heading" className="mt-12 border-t pt-10">
        <h2 id="agg-faq-heading" className="text-2xl font-bold tracking-tight">Časté otázky ke Srovnávači</h2>
        <dl className="mt-6 grid gap-6 md:grid-cols-2">
          {FAQ_ITEMS.map((item) => (
            <div key={item.question} className="rounded-2xl border bg-card p-5">
              <dt className="font-semibold text-foreground">{item.question}</dt>
              <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.answer}</dd>
            </div>
          ))}
        </dl>
      </section>
      {comparison.length > 0 && <section aria-label="Vybraná auta k porovnání" className="fixed inset-x-0 bottom-0 z-40 border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg sm:p-4">
        <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold sm:hidden" role="status">Vybráno {comparison.length}/3</p>
            <p className="hidden text-sm font-semibold sm:block">Vybráno {comparison.length} ze 3 aut{comparison.length === 1 ? " — přidejte ještě jedno auto" : comparison.length === 3 ? " — pro jiné auto nejprve jedno odeberte" : ""}</p>
            <div className="mt-2 hidden flex-wrap gap-2 sm:flex">{comparison.map((car) => <Button key={car.id} size="sm" variant="outline" className="min-w-0 max-w-full gap-2" aria-label={`Odebrat z porovnání: ${car.title}`} onClick={() => toggleCar(car)}><span className="truncate">{car.title}</span><X className="h-4 w-4 shrink-0" aria-hidden /></Button>)}</div>
          </div>
          <div className="flex gap-2"><Button variant="ghost" className="h-11 w-11 p-0 sm:h-10 sm:w-auto sm:px-4" aria-label="Vymazat výběr" onClick={() => { setComparison([]); setComparisonOpen(false); }}><X className="h-4 w-4 sm:hidden" aria-hidden /><span className="hidden sm:inline">Vymazat výběr</span></Button><Button disabled={!hydrated || !canCompare(comparison)} onClick={() => setComparisonOpen(true)}><span className="sm:hidden">Porovnat</span><span className="hidden sm:inline">Porovnat auta ({comparison.length})</span></Button></div>
        </div>
      </section>}
      <Dialog open={comparisonOpen && canCompare(comparison)} onOpenChange={setComparisonOpen}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-6xl min-w-0 overflow-y-auto rounded-2xl p-4 sm:p-6">
          <DialogTitle className="pr-8">Porovnání vybraných aut</DialogTitle>
          <DialogDescription>Údaje pocházejí z inzerátů, nikoli z technické prohlídky. Na telefonu posuňte tabulku do stran. Kontrola vozu od 3 790 Kč včetně DPH + doprava.</DialogDescription>
          <ComparisonTable listings={comparison} now={now} onRemove={(listing) => { toggleCar(listing); if (comparison.length <= 2) setComparisonOpen(false); }} onBook={(listing) => { setComparisonOpen(false); setBookingListing(listing); }} />
        </DialogContent>
      </Dialog>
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
      <Dialog open={typeListing !== null} onOpenChange={(open) => { if (!open) setTypeListing(null); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-2xl overflow-y-auto rounded-2xl">
          <DialogTitle className="pr-8">Průměrná prodejní cena — {typeListing?.brand} {typeListing?.model}</DialogTitle>
          <DialogDescription>
            Za poslední 3 měsíce. Zaplacenou cenu inzerát neuvádí, proto počítáme s poslední inzerovanou cenou vozů, které z nabídky zmizely.
          </DialogDescription>
          {typeListing && <TypePricesPanel key={typeListing.id} listing={typeListing} onSimilar={() => showSimilar(typeListing)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AggregatorFilters({ search, brands, facets, onApply }: { search: SearchState; brands: string[]; facets: Array<{ brand: string; model: string | null }>; onApply: (next: SearchState) => void }) {
  const hydrated = useHydrated();
  const [draft, setDraft] = useState(() => ({
    q: search.q ?? "", yearFrom: String(search.yearFrom ?? ""), yearTo: String(search.yearTo ?? ""),
    priceFrom: String(search.priceFrom ?? ""), priceTo: String(search.priceTo ?? ""),
    kmFrom: String(search.kmFrom ?? ""), kmTo: String(search.kmTo ?? ""),
    powerFrom: String(search.powerFrom ?? ""), powerTo: String(search.powerTo ?? ""),
  }));

  const [picks, setPicks] = useState<SearchState>(() => ({
    ...(search.brand ? { brand: search.brand } : {}), ...(search.model ? { model: search.model } : {}),
    ...(search.fuel ? { fuel: search.fuel } : {}), ...(search.transmission ? { transmission: search.transmission } : {}),
    ...(search.status === "removed" ? { status: "removed" } : {}),
  }));
  const filters = activeFilters(search);
  const advancedCount = filters.filter(({ key }) => ADVANCED_FILTERS.includes(key)).length;
  const [expanded, setExpanded] = useState(advancedCount > 0);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const models = facets.filter((facet) => facet.brand === picks.brand && facet.model).map((facet) => facet.model as string);
  const removed = picks.status === "removed";
  const select = (key: "brand" | "model" | "fuel" | "transmission" | "status", value: string) => {
    setPicks((prev) => {
      const next = { ...prev };
      if (value === ALL || (key === "status" && value === "active")) delete next[key]; else next[key] = value;
      if (key === "brand") delete next.model;
      return next;
    });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const patch: SearchState = { ...picks };
    const drop: Array<keyof SearchState> = [];
    if (draft.q.trim()) patch.q = draft.q.trim(); else drop.push("q");
    for (const key of ["yearFrom", "yearTo", "priceFrom", "priceTo", "kmFrom", "kmTo", "powerFrom", "powerTo"] as const) {
      const value = Number(draft[key]);
      if (draft[key].trim() && Number.isFinite(value) && value >= 0) patch[key] = Math.trunc(value); else drop.push(key);
    }
    for (const key of drop) delete patch[key];
    if (search.sort) patch.sort = search.sort;
    onApply(patch);
  };

  return (
    <form aria-label="Filtry vozů" onSubmit={submit} className="mt-4 rounded-2xl border bg-card p-3 shadow-sm sm:mt-8 sm:p-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Hledat v názvu" id="agg-q"><Input id="agg-q" value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} placeholder="např. Octavia Combi" maxLength={80} /></Field>
          <div id="agg-mobile-filters" className={`${mobileFiltersOpen ? "grid" : "hidden"} grid-cols-2 gap-3 sm:contents`}>
          <Pick label="Značka" value={picks.brand} onChange={(value) => select("brand", value)} options={brands} all="Všechny značky" />
          <Pick label="Model" value={picks.model} onChange={(value) => select("model", value)} options={models} all={picks.brand ? "Všechny modely" : "Nejdřív vyberte značku"} disabled={!models.length} />
          <Field label="Cena do (Kč)" id="agg-price-to"><Input id="agg-price-to" inputMode="numeric" value={draft.priceTo} onChange={(event) => setDraft({ ...draft, priceTo: event.target.value })} /></Field>
          <Field label="Rok od" id="agg-year-from"><Input id="agg-year-from" inputMode="numeric" placeholder="např. 2018" value={draft.yearFrom} onChange={(event) => setDraft({ ...draft, yearFrom: event.target.value })} /></Field>
        </div>
          </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-5 sm:gap-3">
          <Button type="button" variant="outline" className="sm:hidden" disabled={!hydrated} aria-expanded={mobileFiltersOpen} aria-controls="agg-mobile-filters" onClick={() => { setMobileFiltersOpen(!mobileFiltersOpen); if (mobileFiltersOpen) setExpanded(false); }}><Settings2 className="mr-2 h-4 w-4" aria-hidden />Filtry{filters.length ? ` (${filters.length})` : ""}</Button>
          <Button type="button" variant="outline" className={mobileFiltersOpen ? "inline-flex" : "hidden sm:inline-flex"} aria-expanded={expanded} aria-controls="agg-advanced-filters" disabled={!hydrated} onClick={() => setExpanded(!expanded)}><Settings2 className="mr-2 h-4 w-4" aria-hidden />Další filtry{advancedCount > 0 ? ` (${advancedCount})` : ""}</Button>
          <Button type="submit" disabled={!hydrated}><Search className="mr-2 h-4 w-4" aria-hidden />Hledat</Button>
          <Button type="button" variant="ghost" disabled={!hydrated} onClick={() => { setDraft({ q: "", yearFrom: "", yearTo: "", priceFrom: "", priceTo: "", kmFrom: "", kmTo: "", powerFrom: "", powerTo: "" }); setPicks({}); setExpanded(false); onApply(clearFilters(search)); }}>Vymazat vše</Button>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Vyberte podmínky a potvrďte je tlačítkem Hledat.</p>
        <div id="agg-advanced-filters" hidden={!expanded} className="mt-5 border-t pt-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Pick label="Palivo" value={picks.fuel} onChange={(value) => select("fuel", value)} options={[...FUELS]} all="Jakékoli palivo" />
          <Pick label="Převodovka" value={picks.transmission} onChange={(value) => select("transmission", value)} options={[...TRANSMISSIONS]} all="Jakákoli" />
          <Field label="Rok do" id="agg-year-to"><Input id="agg-year-to" inputMode="numeric" placeholder="např. 2022" value={draft.yearTo} onChange={(event) => setDraft({ ...draft, yearTo: event.target.value })} /></Field>
          <Field label="Nájezd od (km)" id="agg-km-from"><Input id="agg-km-from" inputMode="numeric" placeholder="např. 50000" value={draft.kmFrom} onChange={(event) => setDraft({ ...draft, kmFrom: event.target.value })} /></Field>
          <Field label="Nájezd do (km)" id="agg-km"><Input id="agg-km" inputMode="numeric" placeholder="např. 150000" value={draft.kmTo} onChange={(event) => setDraft({ ...draft, kmTo: event.target.value })} /></Field>
          <Field label="Výkon motoru od (kW)" id="agg-power-from"><Input id="agg-power-from" inputMode="numeric" placeholder="např. 80" value={draft.powerFrom} onChange={(event) => setDraft({ ...draft, powerFrom: event.target.value })} /></Field>
          <Field label="Výkon motoru do (kW)" id="agg-power-to"><Input id="agg-power-to" inputMode="numeric" placeholder="např. 150" value={draft.powerTo} onChange={(event) => setDraft({ ...draft, powerTo: event.target.value })} /></Field>
          <Field label="Cena od (Kč)" id="agg-price-from"><Input id="agg-price-from" inputMode="numeric" value={draft.priceFrom} onChange={(event) => setDraft({ ...draft, priceFrom: event.target.value })} /></Field>
          <Pick label="Stav inzerátu" value={removed ? "removed" : "active"} onChange={(value) => select("status", value)} options={["active", "removed"]} labels={{ active: "V nabídce", removed: "Stažené (pravděpodobně prodané)" }} />
          </div>
        </div>
      {filters.length > 0 && (
        <div aria-label="Aktivní filtry" className="mt-5 border-t pt-4">
          <p className="mb-2 text-xs font-medium text-muted-foreground">Aktivní filtry</p>
          <div className="flex flex-wrap gap-2">
            {filters.map(({ key, label }) => <Button key={key} type="button" variant="secondary" size="sm" className="h-auto max-w-full whitespace-normal text-left" aria-label={`Zrušit filtr ${label}`} disabled={!hydrated} onClick={() => onApply(removeFilter(search, key))}>{label}<X className="ml-2 h-3.5 w-3.5 shrink-0" aria-hidden /></Button>)}
          </div>
        </div>
      )}
    </form>
  );
}

function TypePricesPanel({ listing, onSimilar }: { listing: AggregatorListing; onSimilar: () => void }) {
  const load = useServerFn(getAggregatorTypePrices);
  const input = { brand: listing.brand ?? "", model: listing.model ?? "", ...(listing.year ? { year: listing.year } : {}) };
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ["aggregator", "type-prices", input], queryFn: () => load({ data: input }) });
  if (isPending) return <p className="py-6 text-sm text-muted-foreground" role="status">Počítáme průměrné ceny…</p>;
  if (isError) return <div className="py-6 text-sm"><p>Průměrné ceny se nepodařilo načíst.</p><Button type="button" variant="outline" className="mt-3" onClick={() => void refetch()}>Zkusit znovu</Button></div>;
  const benchmark = typeBenchmark(data);
  const difference = benchmark ? priceDifferencePercent(listing.price_czk, benchmark.price) : null;
  return (
    <div className="space-y-4 text-sm" data-testid="agg-type-prices">
      <p className="text-muted-foreground">Srovnání stejné značky a modelu ze všech sledovaných zdrojů, včetně Arvalu.</p>
      {data.years && <TypeBlock title={`Ročníky ${data.years.yearFrom}–${data.years.yearTo}`} prices={data.years} />}
      <TypeBlock title="Všechny ročníky modelu" prices={data.model} />
      <div className="rounded-xl border p-4">
        <h3 className="font-semibold">Vývoj inzerované ceny modelu</h3>
        <p className="mt-1 text-muted-foreground">
          {data.model.periodAveragePrice == null || !data.model.periodSince
            ? "Denní historii cen tohoto typu teprve začínáme sbírat."
            : `Průměr za sledované období: ${czk(data.model.periodAveragePrice)} (denní záznamy od ${day(data.model.periodSince)}, celkem ${formatDays(data.model.periodDays)}).`}
        </p>
      </div>
      <div className="rounded-xl bg-muted/60 p-4">
        <h3 className="font-semibold">Tento vůz</h3>
        <p className="mt-1">
          {listing.price_czk == null ? "Inzerát cenu neuvádí." : difference == null || !benchmark
            ? `${czk(listing.price_czk)} — pro srovnání s průměrem je zatím málo dat.`
            : `${czk(listing.price_czk)} — ${difference === 0 ? "stejně jako" : `o ${Math.abs(difference)} % ${difference < 0 ? "levnější" : "dražší"} než`} ${benchmark.label} (${czk(benchmark.price)}).`}
        </p>
      </div>
      <Button type="button" variant="outline" className="w-full gap-2" onClick={onSimilar}><CopyPlus className="h-4 w-4" aria-hidden />Zobrazit podobné vozy</Button>
    </div>
  );
}

function TypeBlock({ title, prices }: { title: string; prices: TypePrices }) {
  const enough = prices.soldCount >= TYPE_MIN_SAMPLE;
  return (
    <div className="rounded-xl border p-4">
      <h3 className="font-semibold">{title}</h3>
      <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Průměrná prodejní cena</dt>
          <dd className="text-lg font-extrabold text-primary">{enough ? czk(prices.averageSoldPrice) : "zatím málo dat"}</dd>
          <dd className="text-xs text-muted-foreground">{enough ? `medián ${czk(prices.medianSoldPrice)} · ` : ""}prodaných vozů za 3 měsíce: {prices.soldCount.toLocaleString("cs-CZ")}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Průměrná doba prodeje</dt>
          <dd className="text-lg font-extrabold">{enough && prices.averageDays != null ? formatDays(prices.averageDays) : "zatím málo dat"}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs text-muted-foreground">Aktuálně v nabídce</dt>
          <dd>{prices.offeredCount.toLocaleString("cs-CZ")} vozů{prices.averageOfferedPrice == null ? "" : `, průměrná inzerovaná cena ${czk(prices.averageOfferedPrice)}`}</dd>
        </div>
      </dl>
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

function ListingCard({ listing, now, onAnalyze, onBook, onTypePrices, onSimilar, comparisonSelected, comparisonFull, onCompare, recommendation }: { listing: AggregatorListing; now: Date; onAnalyze: () => void; onBook: () => void; onTypePrices: () => void; onSimilar: () => void; comparisonSelected: boolean; comparisonFull: boolean; onCompare: () => void; recommendation?: string }) {
  const hydrated = useHydrated();
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const imageUrl = listingPreviewPhotos(listing.image_url).find((url) => !failedImages.includes(url));
  const failImage = () => { if (imageUrl) setFailedImages((failed) => failed.includes(imageUrl) ? failed : [...failed, imageUrl]); };
  const days = daysOnMarket(listing, now);
  const window = removalWindowDays(listing);
  const steps = priceTimeline(listing.price_history);
  const { discount: drop, newlyAdded, longOnMarket } = listingCardHighlights(listing, now);
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted" data-testid="agg-photo">
        {imageUrl
          ? <img ref={(image) => { if (image?.complete && image.naturalWidth === 0) failImage(); }} src={imageUrl} alt={`Fotografie vozu ${listing.title}`} width={480} height={360} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={failImage} className="h-full w-full object-cover" />
          : <div className="flex h-full flex-col items-center justify-center gap-2 text-muted-foreground"><Car className="h-10 w-10" aria-hidden /><span className="text-sm">Fotografie není dostupná</span></div>}
        <Button type="button" size="sm" variant={comparisonSelected ? "default" : "secondary"} className="absolute right-3 top-3 shadow-sm" aria-pressed={comparisonSelected} aria-label={`Porovnat: ${listing.title}`} disabled={!hydrated || (comparisonFull && !comparisonSelected)} onClick={onCompare}>{comparisonSelected ? "Vybráno · odebrat" : "Porovnat"}</Button>
      </div>
      <div className="p-4">
        {recommendation && <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold text-primary"><TrendingDown className="h-4 w-4" aria-hidden />{recommendation}</p>}
        <div className="min-w-0">
          <h3 className="line-clamp-2 break-words font-semibold leading-snug">{listing.title}</h3>
          <p className="mt-2 text-xl font-extrabold text-primary">{listing.price_czk == null ? "Cena v inzerátu" : czk(listing.price_czk)}</p>
          {listing.price_warning && <details className="mt-2 rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-xs" data-testid="price-warning">
            <summary className="cursor-pointer font-semibold text-destructive"><TriangleAlert className="mr-1 inline h-4 w-4" aria-hidden />Podezřele nízká cena · o {listing.price_warning.percentBelow} % pod mediánem</summary>
            <div className="mt-2 space-y-2 leading-relaxed text-foreground">
              <p>Medián {listing.price_warning.peerCount.toLocaleString("cs-CZ")} dalších aktivních nabídek {listing.brand} {listing.model}, ročníky {(listing.year ?? 0) - 2}–{(listing.year ?? 0) + 2}, je {czk(listing.price_warning.medianPrice)}. Jde o nabídkové, ne skutečné prodejní ceny.</p>
              <p>Nízká cena sama o sobě není důkaz závady ani podvodu. Nájezd, výbava a stav vozu mohou cenu vysvětlit.</p>
              <p><strong>Co prověřit:</strong> zda cena neplatí jen při financování či bez DPH, poškození a servisní historii. Varováním je požadavek na zálohu před prohlídkou nebo odmítnutí osobní kontroly.</p>
              <p>Před platbou ověřte VIN a vůz prohlédněte; kontrolu technikem objednáte tlačítkem níže. Chybějící upozornění nezaručuje bezpečnou nabídku.</p>
            </div>
          </details>}
          {(drop > 0 || newlyAdded || longOnMarket || listing.removed_at) && <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
            {drop > 0 && <span title="Oproti první načtené ceně" className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-primary"><TrendingDown className="h-3.5 w-3.5" aria-hidden />Zlevněno o {czk(drop)}</span>}
            {longOnMarket && <span title="V nabídce alespoň 30 dní" className="rounded-full bg-secondary px-2.5 py-1 text-secondary-foreground">Dlouho v nabídce</span>}
            {newlyAdded && <span title="Přidáno do Srovnávače během posledních 48 hodin; inzerát může být starší" className="rounded-full bg-accent px-2.5 py-1 text-accent-foreground">Nově přidané</span>}
            {listing.removed_at && <span className="rounded-full bg-muted px-2.5 py-1 text-muted-foreground">Stažený inzerát</span>}
          </div>}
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
      <details className="group border-t px-4 py-3 text-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium [&::-webkit-details-marker]:hidden">Historie ceny <span className="flex items-center gap-2 text-xs text-muted-foreground">{steps.length} {steps.length === 1 ? "záznam" : steps.length >= 2 && steps.length <= 4 ? "záznamy" : "záznamů"}<ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden /></span></summary>
        <div className="mt-3" data-testid="agg-history">
        {steps.length === 0 ? (
          <p className="mt-1 text-muted-foreground">Inzerát cenu neuvádí.</p>
        ) : (
          <ol className="mt-1 space-y-1">
            {steps.map((step) => (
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
      </details>
      <div className="mt-auto space-y-2 border-t px-4 py-3">
        {!listing.removed_at && <Button type="button" className="w-full gap-2" disabled={!hydrated} onClick={onBook}><ClipboardCheck className="h-4 w-4" aria-hidden />Objednat kontrolu technikem</Button>}
        {!listing.removed_at && <p className="text-center text-xs text-muted-foreground">Od 3 790 Kč vč. DPH + doprava</p>}
        <details className="group/actions">
          <summary className="flex cursor-pointer list-none items-center justify-between py-2 text-sm font-medium text-muted-foreground [&::-webkit-details-marker]:hidden">Další možnosti<ChevronDown className="h-4 w-4 transition-transform group-open/actions:rotate-180" aria-hidden /></summary>
          <div className="space-y-2 pt-1">
        <Button type="button" variant="outline" className="w-full gap-2" disabled={!hydrated} onClick={onAnalyze}><Sparkles className="h-4 w-4" aria-hidden />AI kontrola inzerátu</Button>
        {listing.brand && (
          <div className="grid gap-2 sm:grid-cols-2">
            {listing.model && <Button type="button" variant="ghost" size="sm" className="gap-2" disabled={!hydrated} onClick={onTypePrices}><BarChart3 className="h-4 w-4 shrink-0" aria-hidden />Průměrná cena typu</Button>}
            <Button type="button" variant="ghost" size="sm" className={listing.model ? "gap-2" : "gap-2 sm:col-span-2"} disabled={!hydrated} onClick={onSimilar}><CopyPlus className="h-4 w-4 shrink-0" aria-hidden />Podobné vozy</Button>
          </div>
        )}
          </div>
        </details>
      </div>
      <a href={listing.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center justify-center gap-2 border-t px-4 py-3 text-sm font-semibold text-primary hover:bg-muted">
        {/^https:\/\/[^/]+\/?$/.test(listing.url) ? "Nabídka z webu" : listing.removed_at ? "Původní inzerát" : "Otevřít inzerát"} — {listing.source_name}<ExternalLink className="h-4 w-4" aria-hidden />
      </a>
    </li>
  );
}

function ComparisonTable({ listings, now, onBook, onRemove }: { listings: AggregatorListing[]; now: Date; onBook: (listing: AggregatorListing) => void; onRemove: (listing: AggregatorListing) => void }) {
  const rows: Array<{ label: string; value: (listing: AggregatorListing) => React.ReactNode }> = [
    { label: "Cena", value: (car) => car.price_czk == null ? "neuvedeno" : czk(car.price_czk) },
    { label: "Značka / model", value: (car) => [car.brand, car.model].filter(Boolean).join(" ") || "neuvedeno" },
    { label: "Rok výroby", value: (car) => car.year ?? "neuvedeno" },
    { label: "Nájezd", value: (car) => car.mileage_km == null ? "neuvedeno" : `${car.mileage_km.toLocaleString("cs-CZ")} km` },
    { label: "Palivo", value: (car) => car.fuel ?? "neuvedeno" },
    { label: "Výkon", value: (car) => car.power_kw == null ? "neuvedeno" : `${car.power_kw} kW` },
    { label: "Převodovka", value: (car) => car.transmission ?? "neuvedeno" },
    { label: "Lokalita", value: (car) => car.locality ?? "neuvedeno" },
    { label: "Stav nabídky", value: (car) => car.removed_at ? "Stažený inzerát" : "V nabídce" },
    { label: "Doba v nabídce", value: (car) => formatDays(daysOnMarket(car, now)) },
    { label: "První načtená cena", value: (car) => car.first_price_czk == null ? "neuvedeno" : czk(car.first_price_czk) },
    { label: "Zdroj", value: (car) => car.source_name },
    { label: "Naposledy ověřeno", value: (car) => day(car.last_confirmed_at) },
  ];
  return <div className="max-h-[60dvh] min-h-0 min-w-0 overflow-auto rounded-xl border focus-visible:outline-2 focus-visible:outline-ring" tabIndex={0} role="region" aria-label="Tabulka porovnání aut">
    <table className="w-full table-fixed text-left text-sm" style={{ minWidth: `${160 + listings.length * 230}px` }}>
      <caption className="sr-only">Parametry {listings.length} vybraných aut vedle sebe</caption>
      <thead><tr className="border-b bg-muted/50"><th scope="col" className="w-40 p-3 align-top">Parametr</th>{listings.map((car) => <th key={car.id} scope="col" className="p-3 align-top"><p className="break-words font-semibold">{car.title}</p><Button variant="ghost" size="sm" className="mt-2" aria-label={`Odebrat z porovnání: ${car.title}`} onClick={() => onRemove(car)}>Odebrat</Button></th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.label} className="border-b even:bg-muted/30"><th scope="row" className="p-3 align-top font-medium">{row.label}</th>{listings.map((car) => <td key={car.id} className={`break-words p-3 align-top ${row.label === "Cena" ? "text-lg font-bold text-primary" : ""}`}>{row.value(car)}</td>)}</tr>)}
        <tr><th scope="row" className="p-3 align-top font-medium">Další krok</th>{listings.map((car) => <td key={car.id} className="p-3 align-top"><div className="flex flex-col gap-3">{!car.removed_at ? <Button className="h-auto whitespace-normal py-2" onClick={() => onBook(car)}>Objednat kontrolu technikem</Button> : <p className="text-muted-foreground">Inzerát už není v nabídce.</p>}<a href={car.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-2 font-semibold text-primary underline">{/^https:\/\/[^/]+\/?$/.test(car.url) ? "Nabídka z webu" : "Otevřít inzerát"}<ExternalLink className="h-4 w-4 shrink-0" aria-hidden /></a></div></td>)}</tr>
      </tbody>
    </table>
  </div>;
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
