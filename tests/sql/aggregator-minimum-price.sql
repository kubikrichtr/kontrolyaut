-- Run against a test database with permission to call the service-role writers.
-- Self-cleaning integration check; any failed assertion rolls back the whole statement.
DO $test$
DECLARE source uuid := gen_random_uuid(); car uuid; result integer;
BEGIN
 INSERT INTO public.aggregator_sources(id,url,name,kind,active) VALUES(source,'https://price-floor-test.invalid/' || source,'Test cenového limitu','unsupported',false);
 result := public.aggregator_ingest(source,'[{"external_id":"low","url":"https://price-floor-test.invalid/low","title":"Test","price_czk":79999},{"external_id":"edge","url":"https://price-floor-test.invalid/edge","title":"Test","price_czk":80000}]'::jsonb);
 IF result <> 1 OR (SELECT count(*) FROM public.aggregator_listings WHERE source_id=source) <> 1 THEN RAISE EXCEPTION 'Minimum price boundary failed'; END IF;
 result := public.aggregator_ingest(source,'[{"external_id":"edge","url":"https://price-floor-test.invalid/edge","title":"Test","price_czk":79999}]'::jsonb);
 IF EXISTS(SELECT 1 FROM public.aggregator_listings WHERE source_id=source) THEN RAISE EXCEPTION 'Ingest price drop failed'; END IF;
 result := public.aggregator_ingest(source,'[{"external_id":"edge","url":"https://price-floor-test.invalid/edge","title":"Test","price_czk":80000}]'::jsonb);
 SELECT id INTO car FROM public.aggregator_listings WHERE source_id=source;
 result := public.aggregator_record_checks(jsonb_build_array(jsonb_build_object('id',car,'price_czk',79999,'unchanged_checks',0,'next_check_at',now())), '{}'::uuid[], '{}'::uuid[]);
 IF EXISTS(SELECT 1 FROM public.aggregator_listings WHERE source_id=source) OR EXISTS(SELECT 1 FROM public.aggregator_price_history WHERE listing_id=car) THEN RAISE EXCEPTION 'Recheck price drop failed'; END IF;
 DELETE FROM public.aggregator_sources WHERE id=source;
END $test$;
