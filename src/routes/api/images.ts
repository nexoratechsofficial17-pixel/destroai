import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  generateGeminiImages,
  IMAGE_ASPECT_RATIOS,
  type ImageAspectRatio,
  type ReferenceImage,
} from "@/lib/gemini-image.server";
import { parseGeminiKeys } from "@/lib/gemini.server";
import { generateChatCompletion, GatewayError } from "@lovable.dev/ai-gateway";
import { MODEL_TIERS } from "@/lib/models";

/**
 * POST /api/images — text-to-image and image-to-image (reference edit).
 * Server-only route: Gemini keys never reach the browser. Auth mirrors
 * /api/chat (user Bearer token validated against Supabase).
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

const REFERENCE_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

export const Route = createFileRoute("/api/images")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!token) return json(401, "Please sign in again.");

        let body: {
          prompt?: unknown;
          count?: unknown;
          aspectRatio?: unknown;
          referenceImage?: unknown;
        };
        try {
          body = await request.json();
        } catch {
          return json(400, "Invalid request.");
        }

        const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
        if (!prompt) return json(400, "Describe the image you want first.");
        const count =
          typeof body.count === "number" && Number.isFinite(body.count)
            ? Math.min(4, Math.max(1, Math.floor(body.count)))
            : 1;
        const aspectRatio =
          typeof body.aspectRatio === "string" &&
          (IMAGE_ASPECT_RATIOS as readonly string[]).includes(body.aspectRatio)
            ? (body.aspectRatio as ImageAspectRatio)
            : undefined;

        let referenceImage: ReferenceImage | null = null;
        if (body.referenceImage !== undefined && body.referenceImage !== null) {
          const ref = body.referenceImage as { mimeType?: unknown; data?: unknown };
          if (
            typeof ref !== "object" ||
            typeof ref.mimeType !== "string" ||
            !REFERENCE_MIME_TYPES.has(ref.mimeType) ||
            typeof ref.data !== "string" ||
            ref.data.length > 600_000 ||
            !/^[A-Za-z0-9+/=\s]+$/.test(ref.data)
          ) {
            return json(
              400,
              "That reference image couldn't be accepted. Try a smaller PNG/JPEG/WebP.",
            );
          }
          referenceImage = { mimeType: ref.mimeType, data: ref.data.replace(/\s/g, "") };
        }

        if (!parseGeminiKeys().length)
          return json(
            502,
            "Image generation is not configured on the server yet. Add GEMINI_API_KEY to .env and restart.",
          );

        const supabase = userClient(token);
        const { data: userData, error: userErr } = await supabase.auth.getUser(token);
        if (userErr || !userData.user)
          return json(401, "Your session expired. Please sign in again.");

        // Try Lovable gateway first (when LOVABLE_API_KEY is configured) —
        // no local installation needed; works purely via API, like Claude.
        let raw = "";
        let lastError: unknown;
        const lovableKey = process.env["LOVABLE_API_KEY"]?.trim();
        if (lovableKey) {
          try {
            const res = (await generateChatCompletion({
              model: MODEL_TIERS.balanced.slug,
              messages: [
                { role: "system" as const, content: "You are an AI artist. Output only a data URL of a generated image in the format DATA_URL_HERE — no explanations, no markdown, no commentary. The image should match the user's prompt exactly." },
                { role: "user" as const, content: prompt },
              ],
            } as never));
            // Type-safe extract of the first choice's text content
            const choices = (res as any)?.choices;
            if (choices && Array.isArray(choices)) {
              const first = choices[0];
              raw = (first && first.message && first.message.content) ? String(first.message.content) : "";
            }
          } catch (e) {
            lastError = e;
          }
        }
        if (!raw) {
          // Fall back to Gemini (quota-dependent, may 429)
          try {
            const images = await generateGeminiImages({
              prompt,
              count,
              ...(aspectRatio ? { aspectRatio } : {}),
              referenceImage,
            });
            return Response.json({ images, requested: count });
          } catch (e) {
            console.error("image generation failed", e);
            const message =
              e instanceof Error && e.message
                ? e.message
                : "Image generation failed. Please try again.";
            return json(502, message);
          }
        } else {
          // Lovable succeeded — its text should be a data URL
          if (!raw.startsWith("data:")) {
            return json(502, "Lovable gateway returned unexpected format.");
          }
          return Response.json({ images: [{ dataUrl: raw, mimeType: "image/png" }], requested: count });
        }
      },
    },
  },
});