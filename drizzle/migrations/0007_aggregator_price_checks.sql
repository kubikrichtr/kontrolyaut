ALTER TABLE public.aggregator_listings
  ADD COLUMN price_checked_at timestamptz,
  ADD COLUMN unchanged_checks smallint NOT NULL DEFAULT 0,
  ADD COLUMN next_check_at timestamptz NOT NULL DEFAULT now();

UPDATE public.aggregator_listings
  SET next_check_at = last_checked_at + interval '12 hours',
      price_checked_at = CASE WHEN price_czk IS NOT NULL THEN last_seen_at END;

CREATE INDEX aggregator_listings_next_check_idx ON public.aggregator_listings (source_id, next_check_at) WHERE status = 'active';

-- A listing seen again in a source's result list had its price read: record that, and restart the quiet count when the price moved.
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
  v_count integer := 0;
BEGIN
  FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    v_price := nullif(r->>'price_czk', '')::integer;
    v_id := NULL;
    SELECT id, price_czk INTO v_id, v_old FROM public.aggregator_listings
      WHERE source_id = p_source_id AND external_id = r->>'external_id';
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

-- Single-ad rechecks: p_alive is [{id, price_czk, unchanged_checks, next_check_at}]; a missing price keeps the last known one.
-- Disappearances keep going through aggregator_mark_checked so the sale-date rule stays in one place.
CREATE FUNCTION public.aggregator_record_checks(p_alive jsonb, p_gone uuid[], p_unknown uuid[]) RETURNS integer
LANGUAGE plpgsql SET search_path = public AS $function$
DECLARE
  r jsonb;
  v_id uuid;
  v_old integer;
  v_price integer;
  v_changed integer := 0;
BEGIN
  FOR r IN SELECT * FROM jsonb_array_elements(p_alive) LOOP
    v_price := nullif(r->>'price_czk', '')::integer;
    v_id := NULL;
    SELECT id, price_czk INTO v_id, v_old FROM public.aggregator_listings WHERE id = (r->>'id')::uuid FOR UPDATE;
    CONTINUE WHEN v_id IS NULL;
    UPDATE public.aggregator_listings SET
      last_checked_at = now(), last_confirmed_at = now(),
      price_czk = coalesce(v_price, price_czk),
      price_checked_at = CASE WHEN v_price IS NOT NULL THEN now() ELSE price_checked_at END,
      unchanged_checks = (r->>'unchanged_checks')::smallint,
      next_check_at = (r->>'next_check_at')::timestamptz
    WHERE id = v_id;
    IF v_price IS NOT NULL AND v_price IS DISTINCT FROM v_old THEN
      INSERT INTO public.aggregator_price_history (listing_id, price_czk) VALUES (v_id, v_price);
      v_changed := v_changed + 1;
    END IF;
  END LOOP;
  PERFORM public.aggregator_mark_checked('{}'::uuid[], p_gone, p_unknown);
  UPDATE public.aggregator_listings SET next_check_at = now() + interval '12 hours' WHERE id = ANY(p_unknown);
  RETURN v_changed;
END $function$;
REVOKE EXECUTE ON FUNCTION public.aggregator_record_checks(jsonb, uuid[], uuid[]) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aggregator_record_checks(jsonb, uuid[], uuid[]) TO service_role;