import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

export const Route = createFileRoute("/api/wispr")({
  server: {
    handlers: {
      GET: () => Response.json({ configured: !!process.env["WISPR_FLOW_API_KEY"]?.trim() }),
      POST: async ({ request }) => {
        const key = process.env["WISPR_FLOW_API_KEY"]?.trim();
        if (!key) return Response.json({ error: "Wispr Flow is not configured." }, { status: 503 });
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        const url = process.env["SUPABASE_URL"];
        const publicKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
        if (!token || !url || !publicKey) return Response.json({ error: "Please sign in again." }, { status: 401 });
        const client = createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
        const { data } = await client.auth.getUser(token);
        if (!data.user) return Response.json({ error: "Please sign in again." }, { status: 401 });
        const length = Number(request.headers.get("content-length") ?? 0);
        if (length > 3_000_000) return Response.json({ error: "Recording is too long." }, { status: 413 });
        let audio: unknown;
        try { audio = (await request.json() as { audio?: unknown }).audio; }
        catch { return Response.json({ error: "Invalid recording." }, { status: 400 }); }
        if (typeof audio !== "string" || !audio.startsWith("UklGR") || audio.length > 3_000_000)
          return Response.json({ error: "Invalid or oversized recording." }, { status: 400 });
        try {
          const result = await fetch("https://platform-api.wisprflow.ai/api/v1/dash/api", {
            method: "POST",
            headers: { "content-type": "application/json", authorization: "Bearer " + key },
            body: JSON.stringify({ audio, context: { app: { type: "ai", name: "Destro AI" } } }),
            signal: AbortSignal.timeout(45000),
          });
          if (!result.ok) return Response.json({ error: "Wispr Flow could not transcribe the recording." }, { status: 502 });
          const body = await result.json() as { text?: unknown };
          if (typeof body.text !== "string") throw new Error("Invalid response");
          return Response.json({ text: body.text });
        } catch {
          return Response.json({ error: "Wispr Flow is temporarily unavailable." }, { status: 502 });
        }
      },
    },
  },
});
