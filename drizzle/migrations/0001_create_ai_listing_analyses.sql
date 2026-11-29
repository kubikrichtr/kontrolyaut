CREATE TABLE public.ai_listing_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  ip_hash text NOT NULL,
  status text NOT NULL DEFAULT 'processing',
  risk_level text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT ai_listing_analyses_status_check CHECK (status IN ('processing', 'completed', 'failed')),
  CONSTRAINT ai_listing_analyses_risk_level_check CHECK (risk_level IS NULL OR risk_level IN ('low', 'medium', 'high')),
  CONSTRAINT ai_listing_analyses_email_length_check CHECK (char_length(email) BETWEEN 3 AND 320),
  CONSTRAINT ai_listing_analyses_ip_hash_check CHECK (ip_hash ~ '^[0-9a-f]{64}$')
);

GRANT ALL ON public.ai_listing_analyses TO service_role;

ALTER TABLE public.ai_listing_analyses ENABLE ROW LEVEL SECURITY;

CREATE INDEX ai_listing_analyses_email_created_at_idx ON public.ai_listing_analyses (email, created_at DESC);
CREATE INDEX ai_listing_analyses_ip_hash_created_at_idx ON public.ai_listing_analyses (ip_hash, created_at DESC);
CREATE INDEX ai_listing_analyses_created_at_idx ON public.ai_listing_analyses (created_at DESC);