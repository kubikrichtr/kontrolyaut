import { useState } from "react";
import { BookingLink } from "@/components/site/BookingLink";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  Check,
  Clipboard,
  FileSearch,
  HelpCircle,
  Loader2,
  Link2,
  AlignLeft,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { analyzeListing } from "@/lib/listing-analysis.functions";
import {
  LISTING_TEXT_MAX,
  LISTING_TEXT_MIN,
  listingAnalysisInputSchema,
  type ListingAnalysisResult,
} from "@/lib/listing-analysis";

const SAMPLE_LISTING = `Škoda Octavia III 2,0 TDI Style, rok výroby 2017, najeto 98 000 km, cena 179 900 Kč.
Auto po firemním majiteli, pravidelně servisované, servisní knížka bohužel ztracená při stěhování. Nová STK, předek byl lehce poškozen, ale vše je profesionálně opravené. Auto je v perfektním stavu, žádné investice. VIN na vyžádání až při osobní prohlídce. Mám ještě dva zájemce, potřebuji rozhodnutí do zítřka. Možná sleva při rychlém jednání.`;

const riskLabels = {
  low: "Nízká obezřetnost stačí",
  medium: "Doporučena zvýšená obezřetnost",
  high: "Vysoká obezřetnost",
} as const;

const severityLabels = { low: "K ověření", medium: "Důležité", high: "Závažný signál" } as const;

export function ListingAnalyzer({ initialText = "", initialUrl = "", compact = false }: { initialText?: string; initialUrl?: string; compact?: boolean }) {
  const runAnalysis = useServerFn(analyzeListing);
  const [email, setEmail] = useState("");
  const [listingText, setListingText] = useState(initialText);
  const [listingUrl, setListingUrl] = useState(initialUrl);
  const [inputMode, setInputMode] = useState<"text" | "url">("text");
  const [consent, setConsent] = useState(false);
  const [analysis, setAnalysis] = useState<ListingAnalysisResult | null>(null);
  const [error, setError] = useState("");
  const [isPending, setIsPending] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setAnalysis(null);

    const parsed = listingAnalysisInputSchema.safeParse({ email, listingText: inputMode === "text" ? listingText : "", listingUrl: inputMode === "url" ? listingUrl : "", consent });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Zkontrolujte prosím vyplněné údaje.");
      return;
    }

    setIsPending(true);
    try {
      const response = await runAnalysis({ data: parsed.data });
      if (response.listingText) {
        setListingText(response.listingText);
        if (inputMode === "url") setInputMode("text");
      }
      if (!response.ok) {
        setError(response.error);
        return;
      }
      setAnalysis(response.analysis);
      window.__lovableEvents?.track?.("project.ai_listing_analysis_completed", { input_mode: inputMode });
    } catch {
      setError("AI analýzu se nepodařilo dokončit. Váš text zůstal ve formuláři; zkuste to prosím později.");
    } finally {
      setIsPending(false);
    }
  };

  const clear = () => {
    setEmail("");
    setListingText("");
    setListingUrl("");
    setInputMode("text");
    setConsent(false);
    setAnalysis(null);
    setError("");
  };

  const copyQuestions = async () => {
    if (!analysis) return;
    try {
      await navigator.clipboard.writeText(analysis.sellerQuestions.map((question, index) => `${index + 1}. ${question}`).join("\n"));
      toast.success("Otázky pro prodávajícího jsou zkopírované.");
    } catch {
      toast.error("Otázky se nepodařilo zkopírovat.");
    }
  };

  return (
    <section id="ai-analyza" className={compact ? "" : "border-y border-border bg-muted/30 py-16 md:py-24"}>
      <div className={compact ? "" : "container-page"}>
        {!compact && <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-primary">
            <Sparkles className="h-4 w-4" /> AI kontrola inzerátu
          </span>
          <h2 className="mt-5 text-3xl font-bold md:text-4xl">Odhalte varovné signály ještě před prohlídkou</h2>
          <p className="mt-4 leading-relaxed text-muted-foreground">
            Vložte text nebo odkaz na inzerát. AI najde nejasnosti, chybějící údaje a připraví konkrétní otázky pro prodávajícího.
          </p>
        </div>}

        <div className={compact ? "mt-2" : "mx-auto mt-10 max-w-4xl rounded-3xl border border-border bg-card p-5 shadow-xl shadow-primary/5 sm:p-8"}>
          <form onSubmit={handleSubmit} noValidate aria-busy={isPending} className="space-y-6">
            <div className="flex gap-1 rounded-lg border border-border bg-muted p-1" role="group" aria-label="Způsob zadání inzerátu">
              <Button type="button" variant={inputMode === "text" ? "default" : "ghost"} className="min-w-0 flex-1 gap-1 px-2 text-xs sm:gap-2 sm:text-sm" aria-pressed={inputMode === "text"} disabled={isPending} onClick={() => { setInputMode("text"); setError(""); setAnalysis(null); }}>
                <AlignLeft className="h-4 w-4" /> Text inzerátu
              </Button>
              <Button type="button" variant={inputMode === "url" ? "default" : "ghost"} className="min-w-0 flex-1 gap-1 px-2 text-xs sm:gap-2 sm:text-sm" aria-pressed={inputMode === "url"} disabled={isPending} onClick={() => { setInputMode("url"); setError(""); setAnalysis(null); }}>
                <Link2 className="h-4 w-4" /> Odkaz na inzerát
              </Button>
            </div>
            {inputMode === "url" && (
              <div>
                <Label htmlFor="listing-url">Odkaz na inzerát</Label>
                <Input id="listing-url" type="url" value={listingUrl} onChange={(event) => setListingUrl(event.target.value)} disabled={isPending} maxLength={2048} placeholder="https://auto.bazos.cz/inzerat/…" className="mt-2 h-12 bg-background text-base sm:text-sm" aria-describedby="listing-url-help" />
                <p id="listing-url-help" className="mt-2 text-xs leading-relaxed text-muted-foreground">Sauto, Bazoš, TipCars, Sbazar, CARS-EU, Auto ESA, AAA Auto, mobile.de a AutoScout24. U blokovaných stránek vložte text ručně.</p>
              </div>
            )}
            {inputMode === "text" && (
            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <Label htmlFor="listing-text">Text inzerátu</Label>
                <Button
                  type="button"
                  variant="link"
                  className="h-auto whitespace-normal p-0 text-right text-sm"
                  disabled={isPending}
                  onClick={() => {
                    setListingText(SAMPLE_LISTING);
                    setAnalysis(null);
                    setError("");
                  }}
                >
                  Vložit ukázkový inzerát
                </Button>
              </div>
              <Textarea
                id="listing-text"
                value={listingText}
                onChange={(event) => setListingText(event.target.value)}
                disabled={isPending}
                maxLength={LISTING_TEXT_MAX}
                placeholder="Sem zkopírujte celý text inzerátu včetně ceny, roku výroby, najetých kilometrů a dalších údajů…"
                className="min-h-52 resize-y rounded-xl bg-background p-4 text-base leading-relaxed sm:text-sm"
                aria-describedby="listing-text-help"
              />
              <div id="listing-text-help" className="mt-2 flex justify-between gap-3 text-xs text-muted-foreground">
                <span>Nejméně {LISTING_TEXT_MIN} znaků. Text inzerátu neukládáme.</span>
                <span className="shrink-0">{listingText.length.toLocaleString("cs-CZ")} / {LISTING_TEXT_MAX.toLocaleString("cs-CZ")}</span>
              </div>
            </div>
            )}

            <div>
              <Label htmlFor="analysis-email">Váš e-mail</Label>
              <Input
                id="analysis-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={isPending}
                placeholder="např. jan.novak@email.cz"
                className="mt-2 h-12 rounded-lg bg-background text-base sm:text-sm"
              />
              <p className="mt-2 text-xs text-muted-foreground">E-mail použijeme k vyhodnocení poptávky a nabídce nezávislé kontroly vozu.</p>
            </div>

            <label htmlFor="analysis-consent" className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-4 text-sm leading-relaxed text-muted-foreground">
              <input
                id="analysis-consent"
                type="checkbox"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
                disabled={isPending}
                className="mt-1 h-4 w-4 shrink-0 accent-primary"
              />
              <span>
                Souhlasím se zpracováním e-mailu pro provedení analýzy a kontaktování ohledně kontroly vozu. Podrobnosti jsou v{" "}
                <Link to="/ochrana-osobnich-udaju" className="font-medium text-primary hover:underline">zásadách ochrany osobních údajů</Link>.
              </span>
            </label>

            {error && (
              <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row">
              <Button type="submit" size="lg" disabled={isPending} className="h-13 flex-1 rounded-full text-base font-semibold">
                {isPending ? (
                  <><Loader2 className="h-5 w-5 animate-spin" /> {inputMode === "url" ? "Načítám a analyzuji inzerát…" : "Analyzuji inzerát…"}</>
                ) : (
                  <><FileSearch className="h-5 w-5" /> {inputMode === "url" ? "Načíst a analyzovat zdarma" : "Zdarma analyzovat inzerát"}</>
                )}
              </Button>
              {(listingText || listingUrl || email || analysis) && !isPending && (
                <Button type="button" variant="outline" size="lg" onClick={clear} className="h-13 rounded-full">
                  <Trash2 className="h-4 w-4" /> Vymazat
                </Button>
              )}
            </div>
          </form>

          {analysis && (
            <div className="mt-10 border-t border-border pt-8" aria-live="polite">
              <div className="flex flex-col gap-4 rounded-2xl border border-primary/20 bg-primary/5 p-5 sm:flex-row sm:items-start">
                {analysis.riskLevel === "low" ? (
                  <ShieldCheck className="h-8 w-8 shrink-0 text-primary" />
                ) : (
                  <AlertTriangle className={`h-8 w-8 shrink-0 ${analysis.riskLevel === "high" ? "text-destructive" : "text-primary"}`} />
                )}
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">Míra obezřetnosti</p>
                  <h3 className="mt-1 text-xl font-bold">{riskLabels[analysis.riskLevel]}</h3>
                  <p className="mt-2 leading-relaxed text-muted-foreground">{analysis.summary}</p>
                </div>
              </div>

              <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <div>
                  <h3 className="flex items-center gap-2 text-lg font-semibold">
                    <AlertTriangle className="h-5 w-5 text-primary" /> Varovné signály
                  </h3>
                  <div className="mt-4 space-y-3">
                    {analysis.warnings.length > 0 ? analysis.warnings.map((warning, index) => (
                      <article key={`${warning.title}-${index}`} className="rounded-xl border border-border bg-background p-4">
                        <div className="flex items-start justify-between gap-3">
                          <h4 className="font-semibold">{warning.title}</h4>
                          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${warning.severity === "high" ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`}>
                            {severityLabels[warning.severity]}
                          </span>
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{warning.explanation}</p>
                      </article>
                    )) : (
                      <p className="rounded-xl border border-border bg-background p-4 text-sm text-muted-foreground">
                        V textu nebyly nalezeny zřejmé varovné signály. To samo o sobě nepotvrzuje dobrý stav vozu.
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="flex items-center gap-2 text-lg font-semibold">
                    <HelpCircle className="h-5 w-5 text-primary" /> Chybějící informace
                  </h3>
                  {analysis.missingInformation.length > 0 ? (
                    <ul className="mt-4 space-y-3 rounded-xl border border-border bg-background p-5">
                      {analysis.missingInformation.map((item) => (
                        <li key={item} className="flex gap-3 text-sm leading-relaxed text-muted-foreground">
                          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" /> {item}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-4 rounded-xl border border-border bg-background p-4 text-sm text-muted-foreground">Základní údaje jsou v inzerátu uvedené.</p>
                  )}
                </div>
              </div>

              <div className="mt-8 rounded-2xl border border-border bg-background p-5 sm:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <h3 className="text-lg font-semibold">Otázky pro prodávajícího</h3>
                  <Button type="button" variant="outline" size="sm" onClick={copyQuestions} className="self-start rounded-full sm:self-auto">
                    <Clipboard className="h-4 w-4" /> Kopírovat otázky
                  </Button>
                </div>
                <ol className="mt-5 space-y-4">
                  {analysis.sellerQuestions.map((question, index) => (
                    <li key={`${question}-${index}`} className="flex gap-3 text-sm leading-relaxed sm:text-base">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{index + 1}</span>
                      <span>{question}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="mt-8 rounded-2xl bg-muted p-5 text-center">
                <p className="mx-auto max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  AI hodnotí pouze text inzerátu a nenahrazuje diagnostiku ani fyzickou prohlídku. Skutečný stav vozu ověří nezávislý technik přímo u prodávajícího.
                </p>
                <BookingLink className="btn-primary mt-5">
                  <Check className="h-4 w-4" /> Objednat nezávislou kontrolu
                </BookingLink>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
