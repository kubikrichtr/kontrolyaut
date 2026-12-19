import { createFileRoute } from "@tanstack/react-router";

// Car photos copied from an approved export live in a private bucket; this serves only those files, by exact name.
export const Route = createFileRoute("/api/aggregator-photo/$name")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const match = /^[0-9A-Za-z-]{5,60}\.(jpg|png)$/.exec(params.name);
        if (!match) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const file = await supabaseAdmin.storage.from("aggregator-photos").download(`tipcars/${params.name}`);
        if (file.error || !file.data) return new Response("Not found", { status: 404 });
        return new Response(file.data, { headers: { "Content-Type": match[1] === "png" ? "image/png" : "image/jpeg", "Cache-Control": "public, max-age=604800", "X-Content-Type-Options": "nosniff" } });
      },
    },
  },
});
