import { z } from "zod";

export const RUN_COLUMNS = "id, source_name, source_kind, mode, outcome, started_at, finished_at, duration_ms, loaded, added, checked, price_changes, removed, unclear, requests, failed_pages, next_position, message";

/** Public run history filter; unknown or out-of-range values fall back instead of failing the admin view. */
export const aggregatorRunsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).catch(50),
  source: z.enum(["bazos", "sauto", "tipcars", "arval", "sbazar", "annonce"]).optional().catch(undefined),
  outcome: z.enum(["ok", "partial", "failed", "idle"]).optional().catch(undefined),
});
