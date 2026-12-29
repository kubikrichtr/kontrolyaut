CREATE FUNCTION public.aggregator_price_warning_benchmarks(p_ids uuid[])
RETURNS TABLE(listing_id uuid, peer_count bigint, median_price numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT l.id, peers.peer_count, peers.median_price::numeric
 FROM public.aggregator_listings l
 CROSS JOIN LATERAL (
   SELECT count(*) AS peer_count,
     percentile_cont(0.5) WITHIN GROUP (ORDER BY p.price_czk) AS median_price
   FROM public.aggregator_listings p
   WHERE p.status='active' AND p.removed_at IS NULL AND p.price_czk>=80000
     AND p.id<>l.id AND p.brand=l.brand AND p.model=l.model
     AND p.year BETWEEN l.year-2 AND l.year+2
 ) peers
 WHERE l.id=ANY(p_ids[1:27]) AND l.status='active' AND l.removed_at IS NULL
   AND l.brand IS NOT NULL AND l.model IS NOT NULL AND l.year IS NOT NULL AND l.price_czk>=80000;
$$;
REVOKE ALL ON FUNCTION public.aggregator_price_warning_benchmarks(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aggregator_price_warning_benchmarks(uuid[]) TO anon, authenticated, service_role;
CREATE INDEX aggregator_price_warning_peers_idx ON public.aggregator_listings(brand,model,year,price_czk,id)
 WHERE status='active' AND removed_at IS NULL AND price_czk>=80000;