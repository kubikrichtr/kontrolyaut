CREATE TABLE public.aggregator_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  url text NOT NULL UNIQUE,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'unsupported',
  active boolean NOT NULL DEFAULT true,
  last_run_at timestamptz,
  last_status text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.aggregator_sources TO anon, authenticated;
GRANT ALL ON public.aggregator_sources TO service_role;
ALTER TABLE public.aggregator_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read aggregator sources" ON public.aggregator_sources FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE public.aggregator_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES public.aggregator_sources(id) ON DELETE CASCADE,
  url text NOT NULL UNIQUE,
  brand text,
  last_crawled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX aggregator_targets_source_idx ON public.aggregator_targets (source_id, last_crawled_at);
GRANT ALL ON public.aggregator_targets TO service_role;
ALTER TABLE public.aggregator_targets ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.aggregator_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES public.aggregator_sources(id) ON DELETE CASCADE,
  external_id text NOT NULL,
  url text NOT NULL,
  title text NOT NULL,
  snippet text,
  image_url text,
  brand text,
  model text,
  year integer,
  mileage_km integer,
  fuel text,
  transmission text,
  power_kw integer,
  price_czk integer,
  first_price_czk integer,
  locality text,
  postal_code text,
  posted_on date,
  status text NOT NULL DEFAULT 'active',
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  last_checked_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  UNIQUE (source_id, external_id)
);
CREATE INDEX aggregator_listings_recheck_idx ON public.aggregator_listings (status, last_checked_at);
CREATE INDEX aggregator_listings_brand_model_idx ON public.aggregator_listings (brand, model);
CREATE INDEX aggregator_listings_price_idx ON public.aggregator_listings (price_czk);
CREATE INDEX aggregator_listings_first_seen_idx ON public.aggregator_listings (first_seen_at DESC, id);
GRANT SELECT ON public.aggregator_listings TO anon, authenticated;
GRANT ALL ON public.aggregator_listings TO service_role;
ALTER TABLE public.aggregator_listings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read aggregator listings" ON public.aggregator_listings FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE public.aggregator_price_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.aggregator_listings(id) ON DELETE CASCADE,
  price_czk integer NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX aggregator_price_history_listing_idx ON public.aggregator_price_history (listing_id, recorded_at);
GRANT SELECT ON public.aggregator_price_history TO anon, authenticated;
GRANT ALL ON public.aggregator_price_history TO service_role;
ALTER TABLE public.aggregator_price_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read aggregator price history" ON public.aggregator_price_history FOR SELECT TO anon, authenticated USING (true);

CREATE FUNCTION public.aggregator_ingest(p_source_id uuid, p_rows jsonb) RETURNS integer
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
        last_seen_at = now(), last_checked_at = now(), status = 'active', removed_at = NULL,
        title = r->>'title', snippet = r->>'snippet', image_url = r->>'image_url',
        price_czk = coalesce(v_price, price_czk)
      WHERE id = v_id;
      IF v_price IS NOT NULL AND v_price IS DISTINCT FROM v_old THEN
        INSERT INTO public.aggregator_price_history (listing_id, price_czk) VALUES (v_id, v_price);
      END IF;
    END IF;
  END LOOP;
  RETURN v_count;
END $$;
REVOKE EXECUTE ON FUNCTION public.aggregator_ingest(uuid, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aggregator_ingest(uuid, jsonb) TO service_role;

CREATE FUNCTION public.aggregator_mark_checked(p_alive uuid[], p_gone uuid[]) RETURNS void
LANGUAGE sql SET search_path = public AS $$
  UPDATE public.aggregator_listings SET last_checked_at = now() WHERE id = ANY(p_alive);
  UPDATE public.aggregator_listings SET last_checked_at = now(), status = 'removed', removed_at = now()
    WHERE id = ANY(p_gone) AND status = 'active';
$$;
REVOKE EXECUTE ON FUNCTION public.aggregator_mark_checked(uuid[], uuid[]) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aggregator_mark_checked(uuid[], uuid[]) TO service_role;

CREATE FUNCTION public.aggregator_market_stats(p_brand text DEFAULT NULL, p_model text DEFAULT NULL)
RETURNS TABLE (active_count bigint, median_price numeric, removed_count bigint, median_days numeric, median_removed_price numeric)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT
    count(*) FILTER (WHERE status = 'active'),
    percentile_cont(0.5) WITHIN GROUP (ORDER BY price_czk) FILTER (WHERE status = 'active' AND price_czk IS NOT NULL),
    count(*) FILTER (WHERE status = 'removed'),
    percentile_cont(0.5) WITHIN GROUP (ORDER BY greatest(0, removed_at::date - coalesce(posted_on, first_seen_at::date))) FILTER (WHERE status = 'removed'),
    percentile_cont(0.5) WITHIN GROUP (ORDER BY price_czk) FILTER (WHERE status = 'removed' AND price_czk IS NOT NULL)
  FROM public.aggregator_listings
  WHERE (p_brand IS NULL OR brand = p_brand) AND (p_model IS NULL OR model = p_model);
$$;
GRANT EXECUTE ON FUNCTION public.aggregator_market_stats(text, text) TO anon, authenticated, service_role;

CREATE FUNCTION public.aggregator_facets()
RETURNS TABLE (brand text, model text, listings bigint)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT brand, model, count(*) FROM public.aggregator_listings
  WHERE brand IS NOT NULL GROUP BY brand, model ORDER BY brand, model;
$$;
GRANT EXECUTE ON FUNCTION public.aggregator_facets() TO anon, authenticated, service_role;