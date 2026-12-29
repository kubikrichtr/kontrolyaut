<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture
- Track successful AI listing analyses directly in the existing submit handler through the injected visitor event API; include only the input mode so analytics never receives email, listing text, or URLs.
- AI listing analysis uses `@lovable.dev/ai-gateway` only inside a server function; the browser calls the app function so provider credentials and prompts never enter the client bundle.
- Listing URL imports run inside the existing email/consent-gated analysis function; allowlist marketplace HTTPS hosts on every redirect and bound fetch duration/body size to prevent SSRF and unbounded requests. Parse HTML and vehicle JSON-LD with linkedom server-side, never store imported text or URLs, and fall back to manual text for blocked pages.
- Sauto detail imports use its public same-host item JSON endpoint with ID matching and explicitly selected vehicle fields; never follow Seznam login redirects or include seller contact/profile data in analysis.
- The /srovnavac aggregator reads sources and bounded crawl settings from CARS-EU `ka_settings` (`aggregator_sources`, `aggregator_interval_hours`, `aggregator_sauto_pages_per_run`) on every run so shared admin changes need no redeploy; listings, price history and crawl state live in this project's database, publicly read through anon SELECT policies.
- Aggregator crawling runs only in the cron-authenticated `/api/public/aggregator-sync` route with a fixed per-run budget of pages and re-checks, because one Worker invocation has a hard cap on outgoing requests; write through the service-role-only SQL functions in one call per batch. Its validated `sauto-catchup` mode processes eight pages without old-ad checks, and advances the saved cursor only after ingestion with a compare-and-set check to avoid overwriting concurrent progress.
- Aggregator rows never include seller names or contact details, and a listing counts as withdrawn only on the source's own signal (410, Sauto 404 or non-active item status, Bazoš redirect to its `/inzeraty/` search), so network errors, logins and renamed ads never fake a sale.
- Sale duration runs from the source's posting date to the midpoint between the last check that found the ad and the first that did not; unclear checks only move the ad to the back of the re-check queue.

- Sauto uses one fresh 200-item page and a versioned integer coverage cursor for broad priority-make price segments followed by all-make price bands; split dense segments recursively, reuse spare requests at segment boundaries and advance only successful pages after ingestion, so the fixed budget maximizes coverage without skipping failed pages or the 10,000-offset ceiling.
- TipCars loads only through its official per-seller XML export, switched on by the `TIPCARS_EXPORT_CODE` secret (the code must never reach logs, statuses or stored URLs); without it the source stays pending and never consumes a crawler turn. Follow the export rules: download a seller feed only when its change time differs, at most about twice a day, and serve photos from our private `aggregator-photos` bucket through `/api/aggregator-photo/$name`, never hotlinked.
- A TipCars ad counts as withdrawn only when it is missing from a complete, error-free feed of its seller; refused or truncated answers change nothing.
- Single-ad re-checks read the current price in the same request as the availability check and write through `aggregator_record_checks`; the back-off for unchanged prices is decided in `nextPriceCheck` (TypeScript, unit-tested) and stored per listing in `next_check_at`, so the fixed re-check budget goes to ads whose price moves.
- Arval aggregator reads its public used-car list HTML in a bounded rotating window of pages (cursor in `crawl_offset`, back to page 1 after the last page) and stores only car facts from the cards, never the licence plate shown on detail pages; a car counts as withdrawn only when its detail address forwards to a same-host page that no longer carries its number.
- Sbazar crawling reads only its public passenger-car search JSON and ID-matched item JSON, visits at most 24 details plus two list requests per run, and persists selected car facts only; withdrawals require detail 404/410 or explicit sold/inactive/deleted state, never login, redirects or failed parsing.
- Annonce crawling uses only passenger-car offer cards, one fresh and three rotating list pages per run, with selected vehicle facts instead of free-form descriptions to exclude contacts and VINs; rechecks require a matching canonical detail ID, and only HTTP 410 confirms withdrawal because errors and renamed URLs are ambiguous.
- Every crawl run appends one row to `aggregator_runs` through `aggregator_log_run`, the same call that stamps the source's last status, so logging adds no request to the fixed budget; the table has no public read policy and is served to the CARS-EU admin only by `/api/public/aggregator-runs` (service-role read of fixed columns, bounded limit), which requires the shared `AGGREGATOR_RUNS_ADMIN_SECRET` bearer secret supplied by the CARS-EU server, so it holds counts and fixed Czech texts only, never raw error messages. A failed history write never fails an already stored catch-up batch.

- The aggregator enforces the minimum listing price in both ingestion and price-recheck SQL writers, deleting below-floor cars without marking them sold; Sauto partitions and fresh search use the matching client-safe floor so cheap segments consume no crawl budget.
- An ad number can be reused for another car: `aggregator_ingest` (all sources but TipCars) and the Bazoš re-check compare brand and model (`aggregator_same_vehicle` / `isSameVehicle`, unknown values never differ), close the stored car as withdrawn and start the new one with a clean price history, so a rewritten ad never shows a fake discount.
- Sauto ingestion (`mode: sauto`, also the hourly fallback) never rechecks ads; `sauto-recheck` uses the shared bounded writer without stamping crawl progress, so maintenance cannot mask ingestion outages. Modes log separately; other sources retain combined runs.
