CREATE TABLE public.aggregator_daily_recommendations (
  day_key date NOT NULL,
  scope_key text NOT NULL,
  rank smallint NOT NULL CHECK (rank BETWEEN 1 AND 3),
  listing_id uuid NOT NULL REFERENCES public.aggregator_listings(id) ON DELETE CASCADE,
  reason text NOT NULL,
  refreshed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day_key, scope_key, rank)
);

CREATE INDEX aggregator_daily_recommendations_listing_idx
  ON public.aggregator_daily_recommendations (listing_id);

GRANT SELECT ON public.aggregator_daily_recommendations TO anon, authenticated;
GRANT ALL ON public.aggregator_daily_recommendations TO service_role;

ALTER TABLE public.aggregator_daily_recommendations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read daily recommendations"
  ON public.aggregator_daily_recommendations
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE FUNCTION public.aggregator_save_daily_recommendations(
  p_day_key date,
  p_scope_key text,
  p_rows jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.aggregator_daily_recommendations
  WHERE day_key = p_day_key AND scope_key = p_scope_key;

  INSERT INTO public.aggregator_daily_recommendations (day_key, scope_key, rank, listing_id, reason, refreshed_at)
  SELECT
    p_day_key,
    p_scope_key,
    (elem->>'rank')::smallint,
    (elem->>'listing_id')::uuid,
    elem->>'reason',
    now()
  FROM jsonb_array_elements(COALESCE(p_rows, '[]'::jsonb)) AS elem
  WHERE (elem->>'rank')::smallint BETWEEN 1 AND 3
    AND elem->>'listing_id' IS NOT NULL
    AND elem->>'reason' IS NOT NULL;

  DELETE FROM public.aggregator_daily_recommendations
  WHERE day_key < p_day_key - 30;
END;
$$;

REVOKE ALL ON FUNCTION public.aggregator_save_daily_recommendations(date, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aggregator_save_daily_recommendations(date, text, jsonb) TO service_role;

CREATE FUNCTION public.aggregator_smart_recommendation_candidates(
  p_brand text DEFAULT NULL,
  p_model text DEFAULT NULL
)
RETURNS TABLE(
  listing_id uuid,
  peer_count bigint,
  median_price numeric,
  median_km numeric,
  bucket text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
WITH eligible AS MATERIALIZED (
  SELECT
    l.id,
    l.brand,
    l.model,
    l.year,
    l.mileage_km,
    l.price_czk,
    l.first_price_czk,
    l.image_url,
    (l.image_url IS NOT NULL AND l.mileage_km IS NOT NULL AND l.mileage_km > 0 AND l.year IS NOT NULL) AS has_full_info,
    CASE WHEN l.year IS NOT NULL THEN (l.year / 2) ELSE NULL END AS year_bucket
  FROM public.aggregator_listings l
  WHERE l.status = 'active'
    AND l.removed_at IS NULL
    AND l.price_czk >= 80000
    AND (p_brand IS NULL OR l.brand = p_brand)
    AND (p_model IS NULL OR l.model = p_model)
),
medians AS MATERIALIZED (
  SELECT
    e.brand,
    e.model,
    e.year_bucket,
    count(*) AS peer_count,
    percentile_cont(0.5) WITHIN GROUP (ORDER BY e.price_czk)::numeric AS median_price,
    percentile_cont(0.5) WITHIN GROUP (ORDER BY e.mileage_km) FILTER (WHERE e.mileage_km IS NOT NULL AND e.mileage_km > 0)::numeric AS median_km
  FROM eligible e
  WHERE e.brand IS NOT NULL AND e.model IS NOT NULL AND e.year_bucket IS NOT NULL
  GROUP BY e.brand, e.model, e.year_bucket
  HAVING count(*) >= 5
),
scored AS MATERIALIZED (
  SELECT
    e.id,
    e.brand,
    e.year,
    e.mileage_km,
    e.price_czk,
    e.first_price_czk,
    e.has_full_info,
    COALESCE(m.peer_count, 0)::bigint AS peer_count,
    m.median_price,
    m.median_km,
    CASE WHEN m.median_price > 0 THEN (m.median_price - e.price_czk) / m.median_price ELSE NULL END AS below_market_ratio,
    CASE WHEN e.first_price_czk > e.price_czk AND e.first_price_czk > 0 THEN (e.first_price_czk::numeric - e.price_czk) / e.first_price_czk ELSE 0 END AS discount_ratio,
    CASE WHEN m.median_km > 0 AND e.mileage_km > 0 THEN (m.median_km - e.mileage_km) / m.median_km ELSE NULL END AS below_km_ratio
  FROM eligible e
  LEFT JOIN medians m
    ON m.brand = e.brand AND m.model = e.model AND m.year_bucket = e.year_bucket
),
under_market_ranked AS (
  SELECT
    s.id,
    s.peer_count,
    s.median_price,
    s.median_km,
    row_number() OVER (
      PARTITION BY CASE WHEN p_brand IS NULL THEN COALESCE(s.brand, '') ELSE '' END
      ORDER BY s.has_full_info DESC, s.below_market_ratio DESC, s.mileage_km ASC NULLS LAST, s.id
    ) AS brand_rn,
    s.has_full_info,
    s.below_market_ratio,
    s.mileage_km
  FROM scored s
  WHERE s.peer_count >= 5
    AND s.below_market_ratio >= 0.10
    AND s.below_market_ratio <= 0.28
),
under_market AS (
  SELECT u.id AS listing_id, u.peer_count, u.median_price, u.median_km, 'under_market'::text AS bucket
  FROM under_market_ranked u
  WHERE (p_brand IS NOT NULL OR u.brand_rn <= 3)
  ORDER BY u.has_full_info DESC, u.below_market_ratio DESC, u.mileage_km ASC NULLS LAST, u.id
  LIMIT 24
),
discounted_ranked AS (
  SELECT
    s.id,
    s.peer_count,
    s.median_price,
    s.median_km,
    row_number() OVER (
      PARTITION BY CASE WHEN p_brand IS NULL THEN COALESCE(s.brand, '') ELSE '' END
      ORDER BY s.has_full_info DESC, s.discount_ratio DESC, s.price_czk ASC, s.id
    ) AS brand_rn,
    s.has_full_info,
    s.discount_ratio,
    s.price_czk
  FROM scored s
  WHERE s.discount_ratio >= 0.10
    AND s.discount_ratio <= 0.45
    AND (s.below_market_ratio IS NULL OR s.below_market_ratio <= 0.28)
),
discounted AS (
  SELECT d.id AS listing_id, d.peer_count, d.median_price, d.median_km, 'discounted'::text AS bucket
  FROM discounted_ranked d
  WHERE (p_brand IS NOT NULL OR d.brand_rn <= 3)
  ORDER BY d.has_full_info DESC, d.discount_ratio DESC, d.price_czk ASC, d.id
  LIMIT 24
),
value_ranked AS (
  SELECT
    s.id,
    s.peer_count,
    s.median_price,
    s.median_km,
    row_number() OVER (
      PARTITION BY CASE WHEN p_brand IS NULL THEN COALESCE(s.brand, '') ELSE '' END
      ORDER BY (COALESCE(s.below_km_ratio, 0) + GREATEST(0, COALESCE(s.below_market_ratio, 0))) DESC, s.year DESC, s.id
    ) AS brand_rn,
    (COALESCE(s.below_km_ratio, 0) + GREATEST(0, COALESCE(s.below_market_ratio, 0))) AS value_score,
    s.year
  FROM scored s
  WHERE s.has_full_info
    AND s.peer_count >= 5
    AND s.below_km_ratio >= 0.15
    AND s.below_market_ratio >= -0.05
    AND s.below_market_ratio <= 0.28
),
value_picks AS (
  SELECT v.id AS listing_id, v.peer_count, v.median_price, v.median_km, 'value'::text AS bucket
  FROM value_ranked v
  WHERE (p_brand IS NOT NULL OR v.brand_rn <= 3)
  ORDER BY v.value_score DESC, v.year DESC, v.id
  LIMIT 24
),
fallback AS (
  SELECT s.id AS listing_id, s.peer_count, s.median_price, s.median_km, 'fallback'::text AS bucket
  FROM scored s
  WHERE s.below_market_ratio IS NULL OR s.below_market_ratio <= 0.28
  ORDER BY s.has_full_info DESC, s.price_czk ASC, s.id
  LIMIT 12
)
SELECT * FROM under_market
UNION ALL
SELECT * FROM discounted
UNION ALL
SELECT * FROM value_picks
UNION ALL
SELECT * FROM fallback;
$$;

REVOKE ALL ON FUNCTION public.aggregator_smart_recommendation_candidates(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aggregator_smart_recommendation_candidates(text, text) TO anon, authenticated, service_role;