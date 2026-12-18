DROP FUNCTION public.aggregator_market_stats(text, text);

CREATE FUNCTION public.aggregator_market_stats(p_brand text DEFAULT NULL, p_model text DEFAULT NULL)
RETURNS TABLE (
  active_count bigint,
  average_price numeric,
  median_price numeric,
  removed_count bigint,
  average_days numeric,
  median_days numeric,
  median_removed_price numeric
)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT
    count(*) FILTER (WHERE status = 'active'),
    avg(price_czk) FILTER (WHERE status = 'active' AND price_czk IS NOT NULL),
    percentile_cont(0.5) WITHIN GROUP (ORDER BY price_czk) FILTER (WHERE status = 'active' AND price_czk IS NOT NULL),
    count(*) FILTER (WHERE status = 'removed'),
    avg(greatest(0, removed_at::date - coalesce(posted_on, first_seen_at::date))) FILTER (WHERE status = 'removed' AND removed_at IS NOT NULL),
    percentile_cont(0.5) WITHIN GROUP (ORDER BY greatest(0, removed_at::date - coalesce(posted_on, first_seen_at::date))) FILTER (WHERE status = 'removed' AND removed_at IS NOT NULL),
    percentile_cont(0.5) WITHIN GROUP (ORDER BY price_czk) FILTER (WHERE status = 'removed' AND price_czk IS NOT NULL)
  FROM public.aggregator_listings
  WHERE (p_brand IS NULL OR brand = p_brand) AND (p_model IS NULL OR model = p_model);
$$;

GRANT EXECUTE ON FUNCTION public.aggregator_market_stats(text, text) TO anon, authenticated, service_role;