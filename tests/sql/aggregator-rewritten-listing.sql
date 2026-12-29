-- Run against a test database with permission to call the service-role writers.
-- Self-cleaning integration check; any failed assertion rolls back the whole statement.
DO $test$
DECLARE source uuid := gen_random_uuid(); result integer;
BEGIN
 INSERT INTO public.aggregator_sources(id,url,name,kind,active) VALUES(source,'https://rewritten-test.invalid/' || source,'Test přepsaného inzerátu','unsupported',false);
 result := public.aggregator_ingest(source,'[{"external_id":"1","url":"https://rewritten-test.invalid/1","title":"Kia Sorento","brand":"Kia","model":"Sorento","price_czk":695000}]'::jsonb);
 -- Same car, lower price: one listing, two price points.
 result := public.aggregator_ingest(source,'[{"external_id":"1","url":"https://rewritten-test.invalid/1","title":"KIA SORENTO sleva","brand":"Kia","model":null,"price_czk":650000}]'::jsonb);
 IF result <> 0 OR (SELECT count(*) FROM public.aggregator_listings WHERE source_id=source) <> 1
   OR (SELECT count(*) FROM public.aggregator_price_history h JOIN public.aggregator_listings l ON l.id=h.listing_id WHERE l.source_id=source) <> 2 THEN RAISE EXCEPTION 'Same car must keep its history'; END IF;
 -- Another car under the same number: the old one closes at its own price, the new one starts clean.
 result := public.aggregator_ingest(source,'[{"external_id":"1","url":"https://rewritten-test.invalid/1","title":"Škoda Octavia","brand":"Škoda","model":"Octavia","price_czk":165000}]'::jsonb);
 IF result <> 1 THEN RAISE EXCEPTION 'Rewritten ad must count as a new listing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.aggregator_listings WHERE source_id=source AND brand='Kia' AND status='removed' AND price_czk=650000 AND external_id<>'1' AND removed_at IS NOT NULL) THEN RAISE EXCEPTION 'Old car must close as withdrawn with its own price'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.aggregator_listings l WHERE source_id=source AND external_id='1' AND brand='Škoda' AND status='active' AND first_price_czk=165000 AND price_czk=165000
   AND (SELECT count(*) FROM public.aggregator_price_history h WHERE h.listing_id=l.id)=1) THEN RAISE EXCEPTION 'New car must start with a clean history'; END IF;
 DELETE FROM public.aggregator_sources WHERE id=source;
END $test$;
