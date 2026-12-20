CREATE TABLE public.aggregator_type_price_days (
  day date NOT NULL,
  brand text NOT NULL,
  model text NOT NULL,
  active_count integer NOT NULL,
  average_price integer NOT NULL,
  median_price integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (brand, model, day)
);
GRANT SELECT ON public.aggregator_type_price_days TO anon, authenticated;
GRANT ALL ON public.aggregator_type_price_days TO service_role;
ALTER TABLE public.aggregator_type_price_days ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read aggregator type price days" ON public.aggregator_type_price_days FOR SELECT TO anon, authenticated USING (true);

CREATE INDEX aggregator_listings_removed_type_idx ON public.aggregator_listings (brand, model, removed_at) WHERE status = 'removed';

-- One row per vehicle type and Prague calendar day; later runs on the same day refresh it.
CREATE FUNCTION public.aggregator_snapshot_types()
RETURNS integer
LANGUAGE sql SET search_path = public AS $$
  WITH written AS (
    INSERT INTO public.aggregator_type_price_days (day, brand, model, active_count, average_price, median_price)
    SELECT (now() AT TIME ZONE 'Europe/Prague')::date, brand, model, count(*)::integer, round(avg(price_czk))::integer,
           round(percentile_cont(0.5) WITHIN GROUP (ORDER BY price_czk))::integer
    FROM public.aggregator_listings
    WHERE status = 'active' AND brand IS NOT NULL AND model IS NOT NULL AND price_czk IS NOT NULL
    GROUP BY brand, model
    ON CONFLICT (brand, model, day) DO UPDATE
      SET active_count = EXCLUDED.active_count, average_price = EXCLUDED.average_price, median_price = EXCLUDED.median_price, updated_at = now()
    RETURNING 1
  )
  SELECT count(*)::integer FROM written;
$$;
REVOKE ALL ON FUNCTION public.aggregator_snapshot_types() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aggregator_snapshot_types() TO service_role;

-- Three-month figures for one vehicle type, optionally narrowed to a range of production years.
-- The period average comes from the daily type history and therefore covers all years of the model.
CREATE FUNCTION public.aggregator_type_prices(p_brand text, p_model text, p_year_from integer DEFAULT NULL, p_year_to integer DEFAULT NULL)
RETURNS TABLE (
  sold_count bigint,
  average_sold_price numeric,
  median_sold_price numeric,
  average_days numeric,
  offered_count bigint,
  average_offered_price numeric,
  period_average_price numeric,
  period_days bigint,
  period_since date
)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH cars AS (
    SELECT * FROM public.aggregator_listings
    WHERE brand = p_brand AND model = p_model
      AND (p_year_from IS NULL OR year >= p_year_from) AND (p_year_to IS NULL OR year <= p_year_to)
  ), sold AS (
    SELECT * FROM cars WHERE status = 'removed' AND removed_at >= now() - interval '3 months'
  ), history AS (
    SELECT * FROM public.aggregator_type_price_days
    WHERE brand = p_brand AND model = p_model AND day >= ((now() AT TIME ZONE 'Europe/Prague')::date - interval '3 months')::date
  )
  SELECT
    (SELECT count(*) FROM sold WHERE price_czk IS NOT NULL),
    (SELECT avg(price_czk) FROM sold),
    (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY price_czk) FROM sold WHERE price_czk IS NOT NULL),
    (SELECT avg(greatest(0, removed_at::date - coalesce(posted_on, first_seen_at::date))) FROM sold),
    (SELECT count(*) FROM cars WHERE status = 'active' AND price_czk IS NOT NULL),
    (SELECT avg(price_czk) FROM cars WHERE status = 'active'),
    (SELECT sum(average_price::numeric * active_count) / nullif(sum(active_count), 0) FROM history),
    (SELECT count(*) FROM history),
    (SELECT min(day) FROM history);
$$;
GRANT EXECUTE ON FUNCTION public.aggregator_type_prices(text, text, integer, integer) TO anon, authenticated, service_role;

SELECT public.aggregator_snapshot_types();