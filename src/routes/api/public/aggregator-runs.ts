import { createFileRoute } from "@tanstack/react-router";
import { RUN_COLUMNS, aggregatorRunsQuery } from "@/lib/aggregator-runs";

// Read-only crawl history for the CARS-EU administration; it carries counts and statuses only, no personal data.
const HEADERS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Cache-Control": "no-store" };

export const Route = createFileRoute("/api/public/aggregator-runs")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: HEADERS }),
      GET: async ({ request }) => {
        const filter = aggregatorRunsQuery.parse(Object.fromEntries(new URL(request.url).searchParams));
        const { publicDb } = await import("@/lib/aggregator.server");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = publicDb();
        // The history table has no public read rule; this handler is its only reader and returns fixed columns only.
        let runs = supabaseAdmin.from("aggregator_runs").select(RUN_COLUMNS).order("started_at", { ascending: false }).order("id").limit(filter.limit);
        if (filter.source) runs = runs.eq("source_kind", filter.source);
        if (filter.outcome) runs = runs.eq("outcome", filter.outcome);
        const [history, sources] = await Promise.all([
          runs,
          db.from("aggregator_sources").select("name, kind, url, active, last_run_at, last_status").order("name"),
        ]);
        if (history.error || sources.error) {
          console.error("aggregator runs read failed", history.error?.message, sources.error?.message);
          return Response.json({ error: "Historii se nepodařilo načíst" }, { status: 500, headers: HEADERS });
        }
        return Response.json({ sources: sources.data, runs: history.data }, { headers: HEADERS });
      },
    },
  },
});
