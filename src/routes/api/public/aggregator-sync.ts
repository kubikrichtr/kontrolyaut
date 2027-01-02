import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Scheduled and one-off runs both authenticate before parsing input or writing.
export const Route = createFileRoute("/api/public/aggregator-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const input = z.object({ mode: z.enum(["scheduled", "sauto", "sauto-catchup", "sauto-recheck", "daily-recommendations"]).default("scheduled") }).strict();
        let mode: "scheduled" | "sauto" | "sauto-catchup" | "sauto-recheck" | "daily-recommendations";
        try {
          const body = await request.text();
          if (body.length > 256) return Response.json({ error: "Invalid input" }, { status: 400 });
          mode = input.parse(body ? JSON.parse(body) : {}).mode;
        } catch {
          return Response.json({ error: "Invalid input" }, { status: 400 });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { refreshDailyRecommendations, runAggregator, runSautoCatchup, runSautoRecheck, snapshotTypePrices } = await import("@/lib/aggregator.server");
        try {
          if (mode === "daily-recommendations") return Response.json(await refreshDailyRecommendations(supabaseAdmin, new Date(), true));
          if (mode === "sauto-recheck") return Response.json(await runSautoRecheck(supabaseAdmin));
          if (mode === "sauto-catchup") return Response.json(await runSautoCatchup(supabaseAdmin));
          // Sauto has its own half-hourly schedule; the daily price snapshot stays with the hourly run.
          if (mode === "sauto") return Response.json(await runAggregator(supabaseAdmin, "sauto"));
          const result = await runAggregator(supabaseAdmin);
          await snapshotTypePrices(supabaseAdmin);
          await refreshDailyRecommendations(supabaseAdmin, new Date(), false).catch(() => {});
          return Response.json(result);
        } catch {
          return Response.json({ error: "Aggregator run failed" }, { status: 500 });
        }
      },
    },
  },
});
