CREATE TABLE public.aggregator_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid REFERENCES public.aggregator_sources(id) ON DELETE SET NULL,
  source_name text,
  source_kind text,
  mode text NOT NULL DEFAULT 'scheduled' CHECK (mode IN ('scheduled', 'sauto-catchup')),
  outcome text NOT NULL CHECK (outcome IN ('ok', 'partial', 'failed', 'idle')),
  started_at timestamptz NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT now(),
  duration_ms integer NOT NULL DEFAULT 0,
  loaded integer,
  added integer,
  checked integer,
  price_changes integer,
  removed integer,
  unclear integer,
  requests integer,
  failed_pages integer,
  crawl_offset integer,
  next_position text,
  message text NOT NULL DEFAULT ''
);
CREATE INDEX aggregator_runs_started_idx ON public.aggregator_runs (started_at DESC);
CREATE INDEX aggregator_runs_source_started_idx ON public.aggregator_runs (source_id, started_at DESC);
GRANT SELECT ON public.aggregator_runs TO anon, authenticated;
GRANT ALL ON public.aggregator_runs TO service_role;
ALTER TABLE public.aggregator_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read aggregator runs" ON public.aggregator_runs FOR SELECT TO anon, authenticated USING (true);

-- One call per run: optionally stamps the source's last status and appends the run to the history.
CREATE FUNCTION public.aggregator_log_run(p_source_id uuid, p_status text, p_touch boolean, p_run jsonb)
RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF p_touch AND p_source_id IS NOT NULL THEN
    UPDATE public.aggregator_sources SET last_run_at = now(), last_status = p_status WHERE id = p_source_id;
  END IF;
  INSERT INTO public.aggregator_runs (source_id, source_name, source_kind, mode, outcome, started_at, duration_ms,
    loaded, added, checked, price_changes, removed, unclear, requests, failed_pages, crawl_offset, next_position, message)
  SELECT p_source_id, s.name, s.kind,
    COALESCE(p_run->>'mode', 'scheduled'), COALESCE(p_run->>'outcome', 'failed'),
    COALESCE((p_run->>'started_at')::timestamptz, now()),
    GREATEST(0, (extract(epoch FROM now() - COALESCE((p_run->>'started_at')::timestamptz, now())) * 1000)::integer),
    (p_run->>'loaded')::integer, (p_run->>'added')::integer, (p_run->>'checked')::integer, (p_run->>'price_changes')::integer,
    (p_run->>'removed')::integer, (p_run->>'unclear')::integer, (p_run->>'requests')::integer, (p_run->>'failed_pages')::integer,
    (p_run->>'crawl_offset')::integer, left(p_run->>'next_position', 300), left(COALESCE(p_status, ''), 1000)
  FROM (SELECT 1) one LEFT JOIN public.aggregator_sources s ON s.id = p_source_id;
  DELETE FROM public.aggregator_runs WHERE started_at < now() - interval '180 days';
END;
$$;
REVOKE ALL ON FUNCTION public.aggregator_log_run(uuid, text, boolean, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aggregator_log_run(uuid, text, boolean, jsonb) TO service_role;