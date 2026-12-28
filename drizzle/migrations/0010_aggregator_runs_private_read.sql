DROP POLICY IF EXISTS "Anyone can read aggregator runs" ON public.aggregator_runs;
REVOKE SELECT ON public.aggregator_runs FROM anon, authenticated;