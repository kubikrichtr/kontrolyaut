DO $migration$
DECLARE
  definition text;
  marker text := '    v_price := nullif(r->>''price_czk'', '''')::integer;';
BEGIN
  SELECT pg_get_functiondef('public.aggregator_ingest(uuid,jsonb)'::regprocedure) INTO definition;
  IF strpos(definition, marker) = 0 THEN RAISE EXCEPTION 'Missing ingest price assignment'; END IF;
  definition := replace(definition, marker, marker || E'\n    IF v_price < 80000 THEN\n      DELETE FROM public.aggregator_listings WHERE source_id = p_source_id AND external_id = r->>''external_id'';\n      CONTINUE;\n    END IF;');
  EXECUTE definition;
  SELECT pg_get_functiondef('public.aggregator_record_checks(jsonb,uuid[],uuid[])'::regprocedure) INTO definition;
  IF strpos(definition, marker) = 0 THEN RAISE EXCEPTION 'Missing recheck price assignment'; END IF;
  definition := replace(definition, marker, marker || E'\n    IF v_price < 80000 THEN\n      DELETE FROM public.aggregator_listings WHERE id = (r->>''id'')::uuid;\n      CONTINUE;\n    END IF;');
  EXECUTE definition;
END $migration$;