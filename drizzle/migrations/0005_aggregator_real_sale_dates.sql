ALTER TABLE public.aggregator_listings ADD COLUMN last_confirmed_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.aggregator_listings ADD COLUMN removal_detected_at timestamptz;
UPDATE public.aggregator_listings SET last_confirmed_at = CASE WHEN status = 'active' THEN greatest(last_seen_at, last_checked_at) ELSE last_seen_at END WHERE true;
COMMENT ON COLUMN public.aggregator_listings.last_confirmed_at IS 'Last time the source showed the ad as published';
COMMENT ON COLUMN public.aggregator_listings.removal_detected_at IS 'First check that found the ad gone; removed_at is the midpoint between last_confirmed_at and this';

CREATE OR REPLACE FUNCTION public.aggregator_ingest(p_source_id uuid, p_rows jsonb) RETURNS integer
LANGUAGE plpgsql SET search_path = public AS $$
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
      INSERT INTO public.aggregator_listings (source_id, external_id, url, title, snippet, image_url, brand, model, year, mileage_km, fuel, transmission, power_kw, price_czk, first_price_czk, locality, postal_code, posted_on)
      VALUES (p_source_id, r->>'external_id', r->>'url', r->>'title', r->>'snippet', r->>'image_url', r->>'brand', r->>'model',
        nullif(r->>'year', '')::integer, nullif(r->>'mileage_km', '')::integer, r->>'fuel', r->>'transmission', nullif(r->>'power_kw', '')::integer,
        v_price, v_price, r->>'locality', r->>'postal_code', nullif(r->>'posted_on', '')::date)
      RETURNING id INTO v_id;
      v_count := v_count + 1;
      IF v_price IS NOT NULL THEN
        INSERT INTO public.aggregator_price_history (listing_id, price_czk) VALUES (v_id, v_price);
      END IF;
    ELSE
      UPDATE public.aggregator_listings SET
        last_seen_at = now(), last_checked_at = now(), last_confirmed_at = now(),
        status = 'active', removed_at = NULL, removal_detected_at = NULL,
        url = r->>'url', title = r->>'title', snippet = r->>'snippet', image_url = r->>'image_url',
        price_czk = coalesce(v_price, price_czk)
      WHERE id = v_id;
      IF v_price IS NOT NULL AND v_price IS DISTINCT FROM v_old THEN
        INSERT INTO public.aggregator_price_history (listing_id, price_czk) VALUES (v_id, v_price);
      END IF;
    END IF;
  END LOOP;
  RETURN v_count;
END $$;

DROP FUNCTION public.aggregator_mark_checked(uuid[], uuid[]);
CREATE FUNCTION public.aggregator_mark_checked(p_alive uuid[], p_gone uuid[], p_unknown uuid[] DEFAULT '{}') RETURNS void
LANGUAGE sql SET search_path = public AS $$
  UPDATE public.aggregator_listings SET last_checked_at = now(), last_confirmed_at = now() WHERE id = ANY(p_alive);
  UPDATE public.aggregator_listings SET last_checked_at = now() WHERE id = ANY(p_unknown);
  UPDATE public.aggregator_listings SET last_checked_at = now(), status = 'removed', removal_detected_at = now(),
      removed_at = last_confirmed_at + (now() - last_confirmed_at) / 2
    WHERE id = ANY(p_gone) AND status = 'active';
$$;
REVOKE EXECUTE ON FUNCTION public.aggregator_mark_checked(uuid[], uuid[], uuid[]) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aggregator_mark_checked(uuid[], uuid[], uuid[]) TO service_role;