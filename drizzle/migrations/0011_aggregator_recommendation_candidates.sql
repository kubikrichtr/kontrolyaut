CREATE FUNCTION public.aggregator_recommendation_candidates(p_brand text DEFAULT NULL, p_model text DEFAULT NULL)
RETURNS SETOF public.aggregator_listings
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
WITH eligible AS MATERIALIZED (
 SELECT l.* FROM public.aggregator_listings l
 WHERE l.status = 'active' AND l.removed_at IS NULL AND l.price_czk > 0
 AND (p_brand IS NULL OR l.brand = p_brand)
 AND (p_model IS NULL OR l.model = p_model)
), cheapest AS (
 SELECT e.* FROM eligible e ORDER BY e.price_czk, e.id LIMIT 3
), discounted AS (
 SELECT e.* FROM eligible e WHERE e.first_price_czk > e.price_czk
 ORDER BY (e.first_price_czk::numeric - e.price_czk) / e.first_price_czk DESC, e.price_czk, e.id LIMIT 3
)
SELECT * FROM cheapest UNION SELECT * FROM discounted;
$$;
REVOKE ALL ON FUNCTION public.aggregator_recommendation_candidates(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aggregator_recommendation_candidates(text, text) TO anon, authenticated, service_role;
CREATE INDEX IF NOT EXISTS aggregator_active_recommendations_idx ON public.aggregator_listings (brand, model, price_czk, id) WHERE status = 'active' AND removed_at IS NULL AND price_czk > 0;