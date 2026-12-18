import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Called by the hourly schedule only; the shared secret is checked before any work starts.
export const Route = createFileRoute("/api/public/aggregator-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runAggregator } = await import("@/lib/aggregator.server");
        try {
          return Response.json(await runAggregator(supabaseAdmin));
        } catch {
          return Response.json({ error: "Aggregator run failed" }, { status: 500 });
        }
      },
    },
  },
});
