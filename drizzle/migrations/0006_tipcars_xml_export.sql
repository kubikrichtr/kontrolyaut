ALTER TABLE public.aggregator_targets ADD COLUMN feed_stamp text;

CREATE TABLE public.aggregator_photos (
  source_id uuid NOT NULL REFERENCES public.aggregator_sources(id) ON DELETE CASCADE,
  external_id text NOT NULL,
  file_name text NOT NULL,
  stamp text NOT NULL DEFAULT '',
  pending boolean NOT NULL DEFAULT true,
  attempts smallint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_id, external_id)
);
CREATE INDEX aggregator_photos_pending_idx ON public.aggregator_photos (source_id, updated_at) WHERE pending;
REVOKE ALL ON public.aggregator_photos FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.aggregator_photos TO service_role;
ALTER TABLE public.aggregator_photos ENABLE ROW LEVEL SECURITY;

-- A photo is queued again only when the source reports a different file or upload time.
CREATE FUNCTION public.aggregator_queue_photos(p_source_id uuid, p_rows jsonb)
RETURNS void LANGUAGE sql SET search_path TO 'public' AS $$
  INSERT INTO public.aggregator_photos (source_id, external_id, file_name, stamp)
  SELECT DISTINCT ON (r->>'external_id') p_source_id, r->>'external_id', r->>'file_name', coalesce(r->>'stamp', '')
  FROM jsonb_array_elements(p_rows) r
  ON CONFLICT (source_id, external_id) DO UPDATE SET
    pending = aggregator_photos.pending OR (aggregator_photos.file_name, aggregator_photos.stamp) IS DISTINCT FROM (excluded.file_name, excluded.stamp),
    attempts = CASE WHEN (aggregator_photos.file_name, aggregator_photos.stamp) IS DISTINCT FROM (excluded.file_name, excluded.stamp) THEN 0 ELSE aggregator_photos.attempts END,
    file_name = excluded.file_name,
    stamp = excluded.stamp;
$$;

CREATE FUNCTION public.aggregator_photo_stored(p_source_id uuid, p_external_id text, p_url text)
RETURNS void LANGUAGE sql SET search_path TO 'public' AS $$
  UPDATE public.aggregator_photos SET pending = false, attempts = 0, updated_at = now()
    WHERE source_id = p_source_id AND external_id = p_external_id;
  UPDATE public.aggregator_listings SET image_url = p_url
    WHERE source_id = p_source_id AND external_id = p_external_id;
$$;

-- The seller's feed did not change, so every ad of these sellers is still published.
CREATE FUNCTION public.aggregator_confirm_feeds(p_source_id uuid, p_prefixes text[])
RETURNS void LANGUAGE sql SET search_path TO 'public' AS $$
  UPDATE public.aggregator_listings l SET last_checked_at = now(), last_confirmed_at = now()
  WHERE l.source_id = p_source_id AND l.status = 'active'
    AND EXISTS (SELECT 1 FROM unnest(p_prefixes) p WHERE left(l.external_id, length(p)) = p);
$$;

-- A complete seller feed is the source's own signal: an ad missing from it was withdrawn.
CREATE FUNCTION public.aggregator_close_feed(p_source_id uuid, p_prefix text, p_present text[])
RETURNS integer LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE v_count integer;
BEGIN
  UPDATE public.aggregator_listings SET last_checked_at = now(), status = 'removed', removal_detected_at = now(),
      removed_at = last_confirmed_at + (now() - last_confirmed_at) / 2
    WHERE source_id = p_source_id AND status = 'active'
      AND left(external_id, length(p_prefix)) = p_prefix AND NOT (external_id = ANY(p_present));
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;

REVOKE ALL ON FUNCTION public.aggregator_queue_photos(uuid, jsonb), public.aggregator_photo_stored(uuid, text, text), public.aggregator_confirm_feeds(uuid, text[]), public.aggregator_close_feed(uuid, text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aggregator_queue_photos(uuid, jsonb), public.aggregator_photo_stored(uuid, text, text), public.aggregator_confirm_feeds(uuid, text[]), public.aggregator_close_feed(uuid, text, text[]) TO service_role;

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
        url = r->>'url', title = r->>'title', snippet = r->>'snippet', image_url = coalesce(r->>'image_url', image_url),
        price_czk = coalesce(v_price, price_czk)
      WHERE id = v_id;
      IF v_price IS NOT NULL AND v_price IS DISTINCT FROM v_old THEN
        INSERT INTO public.aggregator_price_history (listing_id, price_czk) VALUES (v_id, v_price);
      END IF;
    END IF;
  END LOOP;
  RETURN v_count;
END $function$;