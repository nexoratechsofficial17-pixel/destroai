import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { generateChatCompletion, GatewayError } from "@lovable.dev/ai-gateway";
import type { Database } from "@/integrations/supabase/types";
import { MODEL_TIERS, type ModelTier } from "@/lib/models";
import { geminiText, parseGeminiKeys } from "@/lib/gemini.server";
import { stripCodeFences } from "@/lib/code-workspace";

/**
 * POST /api/codegen — generate or edit code for the Coding workspace.
 * Lovable gateway first (when configured), Gemini keys as fallback.
 * Returns only the code (markdown fences stripped server-side).
 */

function json(status: number, error: string) {
  return Response.json({ error }, { status });
}

function userClient(token: string) {
  return createClient<Database>(
    process.env["SUPABASE_URL"]!,
    process.env["SUPABASE_PUBLISHABLE_KEY"]!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    },
  );
}

const SYSTEM = `You are Destro AI's coding assistant. Output ONLY complete, runnable code for the requested file — no explanations, no markdown fences, no commentary before or after. Preserve the requested language and any constraints in the prompt exactly.`;

export const Route = createFileRoute("/api/codegen")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!token) return json(401, "Please sign in again.");

        let body: { prompt?: unknown; language?: unknown; fileName?: unknown; currentCode?: unknown; tier?: unknown };
        try {
          body = await request.json();
        } catch {
          return json(400, "Invalid request.");
        }
        const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 4000) : "";
        if (!prompt) return json(400, "Describe the code you want first.");
        const language =
          typeof body.language === "string" && body.language.trim()
            ? body.language.trim().slice(0, 40)
            : "javascript";
        const fileName =
          typeof body.fileName === "string" ? body.fileName.trim().slice(0, 120) : "";
        const currentCode =
          typeof body.currentCode === "string" ? body.currentCode.slice(0, 60_000) : "";
        const tier: ModelTier =
          typeof body.tier === "string" && body.tier in MODEL_TIERS
            ? (body.tier as ModelTier)
            : "balanced";

        const supabase = userClient(token);
        const { data: userData, error: userErr } = await supabase.auth.getUser(token);
        if (userErr || !userData.user)
          return json(401, "Your session expired. Please sign in again.");

        const userPrompt = [
          `Language/file: ${fileName || language}`,
          currentCode ? `Current file contents:\n${currentCode}` : "No existing file — create it from scratch.",
          `Request: ${prompt}`,
        ].join("\n\n");
        const messages = [
          { role: "system" as const, content: SYSTEM },
          { role: "user" as const, content: userPrompt },
        ];

        let raw = "";
        let lastError: unknown;
        const lovableKey = process.env["LOVABLE_API_KEY"]?.trim();
        if (lovableKey) {
          try {
            const res = (await generateChatCompletion({
              model: MODEL_TIERS[tier].slug,
              messages,
            } as never)) as {
              choices?: { message?: { content?: string | null } }[];
            };
            raw = res.choices?.[0]?.message?.content ?? "";
          } catch (e) {
            lastError = e;
          }
        }
        if (!raw) {
          const keys = parseGeminiKeys();
          if (!keys.length && !lovableKey)
            return json(
              502,
              "Code generation is not configured on the server yet. Add LOVABLE_API_KEY or GEMINI_API_KEY to .env and restart.",
            );
          try {
            raw = await geminiText(keys, messages, { tier, signal: request.signal });
          } catch (e) {
            lastError = e;
          }
        }
        if (!raw.trim()) {
          console.error("codegen failed", lastError);
          const message =
            lastError instanceof GatewayError && lastError.httpStatus === 429
              ? "Destro AI is busy right now. Please wait a moment and try again."
              : "Code generation failed. Please try again.";
          return json(502, message);
        }
        return Response.json({ code: stripCodeFences(raw) });
      },
    },
  },
});
