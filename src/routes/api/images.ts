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
import { generateLovableImages } from "@/lib/lovable-image.server";
import { generateComfyImages } from "@/lib/comfy-image.server";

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
          provider?: unknown;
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

        const supabase = userClient(token);
        const { data: userData, error: userErr } = await supabase.auth.getUser(token);
        if (userErr || !userData.user)
          return json(401, "Your session expired. Please sign in again.");

        const lovableKey = process.env["LOVABLE_API_KEY"]?.trim();
        const input = {
          prompt,
          count,
          ...(aspectRatio ? { aspectRatio } : {}),
          referenceImage,
        };
        if (body.provider === "comfy") {
          try {
            const images = await generateComfyImages(input, request.signal);
            return Response.json({ images, requested: count });
          } catch (error) {
            if (request.signal.aborted) return json(408, "Image generation was canceled.");
            return json(502, error instanceof Error ? error.message : "Local generation failed.");
          }
        }
        if (lovableKey) {
          try {
            const images = await generateLovableImages(input, request.signal);
            return Response.json({ images, requested: count });
          } catch {
            if (request.signal.aborted) return json(408, "Image generation was canceled.");
            if (!parseGeminiKeys().length) {
              return json(502, "The image provider could not generate an image. Please check AI availability or try again later.");
            }
          }
        }
        try {
          const images = await generateGeminiImages(input);
          return Response.json({ images, requested: count });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Image generation failed. Please try again.";
          return json(502, message);
        }
      },
    },
  },
});
