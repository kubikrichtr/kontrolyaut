CREATE OR REPLACE FUNCTION public.aggregator_same_vehicle(a_brand text, a_model text, b_brand text, b_model text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT NOT coalesce(lower(nullif(a_brand, '')) <> lower(nullif(b_brand, '')), false)
     AND NOT coalesce(lower(nullif(a_model, '')) <> lower(nullif(b_model, '')), false);
$function$;
REVOKE ALL ON FUNCTION public.aggregator_same_vehicle(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aggregator_same_vehicle(text, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.aggregator_ingest(p_source_id uuid, p_rows jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  r jsonb;
  v_id uuid;
  v_old integer;
  v_price integer;
  v_brand text;
  v_model text;
  v_kind text;
  v_count integer := 0;
BEGIN
  SELECT kind INTO v_kind FROM public.aggregator_sources WHERE id = p_source_id;
  FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    v_price := nullif(r->>'price_czk', '')::integer;
    IF v_price < 80000 THEN
      DELETE FROM public.aggregator_listings WHERE source_id = p_source_id AND external_id = r->>'external_id';
      CONTINUE;
    END IF;
    v_id := NULL;
    SELECT id, price_czk, brand, model INTO v_id, v_old, v_brand, v_model FROM public.aggregator_listings
      WHERE source_id = p_source_id AND external_id = r->>'external_id';
    -- A seller who rewrites an ad into another car keeps its number: close the old car and start the new one with a clean price history.
    IF v_id IS NOT NULL AND v_kind IS DISTINCT FROM 'tipcars'
       AND NOT public.aggregator_same_vehicle(v_brand, v_model, r->>'brand', r->>'model') THEN
      PERFORM public.aggregator_mark_checked('{}'::uuid[], ARRAY[v_id], '{}'::uuid[]);
      UPDATE public.aggregator_listings SET external_id = external_id || '~' || id::text WHERE id = v_id;
      v_id := NULL;
    END IF;
    IF v_id IS NULL THEN
      INSERT INTO public.aggregator_listings (source_id, external_id, url, title, snippet, image_url, brand, model, year, mileage_km, fuel, transmission, power_kw, price_czk, first_price_czk, locality, postal_code, posted_on, price_checked_at, next_check_at)
      VALUES (p_source_id, r->>'external_id', r->>'url', r->>'title', r->>'snippet', r->>'image_url', r->>'brand', r->>'model',
        nullif(r->>'year', '')::integer, nullif(r->>'mileage_km', '')::integer, r->>'fuel', r->>'transmission', nullif(r->>'power_kw', '')::integer,
        v_price, v_price, r->>'locality', r->>'postal_code', nullif(r->>'posted_on', '')::date,
        CASE WHEN v_price IS NOT NULL THEN now() END, now() + interval '12 hours')
      RETURNING id INTO v_id;
      v_count := v_count + 1;
      IF v_price IS NOT NULL THEN
        INSERT INTO public.aggregator_price_history (listing_id, price_czk) VALUES (v_id, v_price);
      END IF;
    ELSE
      UPDATE public.aggregator_listings SET
        last_seen_at = now(), last_checked_at = now(), last_confirmed_at = now(),
        status = 'active', removed_at = NULL, removal_detected_at = NULL,
        url = r->>'url', title = r->>'title', snippet = r->>'snippet', image_url = coalesce(r->>'image_url', image_url),
        price_czk = coalesce(v_price, price_czk),
        price_checked_at = CASE WHEN v_price IS NOT NULL THEN now() ELSE price_checked_at END,
        unchanged_checks = CASE WHEN v_price IS NOT NULL AND v_price IS DISTINCT FROM v_old THEN 0 ELSE unchanged_checks END,
        next_check_at = now() + interval '12 hours'
      WHERE id = v_id;
      IF v_price IS NOT NULL AND v_price IS DISTINCT FROM v_old THEN
        INSERT INTO public.aggregator_price_history (listing_id, price_czk) VALUES (v_id, v_price);
      END IF;
    END IF;
  END LOOP;
  RETURN v_count;
END $function$;