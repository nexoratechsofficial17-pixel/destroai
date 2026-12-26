import { parseGeminiKeys } from "./gemini.server";
import type { ImageAspectRatio } from "./image-options";

export { IMAGE_ASPECT_RATIOS } from "./image-options";
export type { ImageAspectRatio } from "./image-options";

/**
 * Gemini image generation via the same server-side keys as chat.
 * Models that accept `responseModalities: ["IMAGE"]` on generateContent
 * (verified live-shape probe: unknown models 404, quota-exhausted keys 429).
 * Reference-image (image-to-image) requests put the inlineData part first,
 * followed by the text instruction — the documented edit pattern.
 */

export const IMAGE_MODELS = ["gemini-2.5-flash-image", "gemini-3.1-flash-image"] as const;

export type GeneratedImage = { dataUrl: string; mimeType: string };
export type ReferenceImage = { mimeType: string; data: string };

type GeminiImageResponse = {
  candidates?: {
    content?: {
      parts?: { text?: string; inlineData?: { mimeType?: string; data?: string } }[];
    };
  }[];
};

/** Extract generated images from a Gemini generateContent response. Pure — unit tested. */
export function parseImageResponse(data: unknown): GeneratedImage[] {
  const parts = (data as GeminiImageResponse)?.candidates?.[0]?.content?.parts ?? [];
  const images: GeneratedImage[] = [];
  for (const part of parts) {
    const inline = part.inlineData;
    if (inline?.data) {
      const mimeType = inline.mimeType ?? "image/png";
      images.push({ dataUrl: `data:${mimeType};base64,${inline.data}`, mimeType });
    }
  }
  return images;
}

export type GenerateImagesInput = {
  prompt: string;
  count: number;
  aspectRatio?: ImageAspectRatio;
  referenceImage?: ReferenceImage | null;
  keys?: string[];
};

/**
 * Generate up to `count` images. Tries keys in order (429 → next key,
 * 404 → next model), generating sequentially on the first working
 * key+model. Throws a quota-specific error when every key is exhausted.
 */
export async function generateGeminiImages(input: GenerateImagesInput): Promise<GeneratedImage[]> {
  const keys = input.keys ?? parseGeminiKeys();
  if (!keys.length) throw new Error("Image generation is not configured (no Gemini keys).");

  const parts: Record<string, unknown>[] = [];
  if (input.referenceImage) {
    parts.push({
      inlineData: { mimeType: input.referenceImage.mimeType, data: input.referenceImage.data },
    });
  }
  parts.push({ text: input.prompt });

  const images: GeneratedImage[] = [];
  let lastStatus = 0;
  let sawQuota = false;

  outer: for (const apiKey of keys) {
    let moveToNextKey = false;
    for (const model of IMAGE_MODELS) {
      if (moveToNextKey) break;
      let failures = 0;
      while (images.length < input.count) {
        let res: Response;
        try {
          res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                contents: [{ role: "user", parts }],
                generationConfig: {
                  responseModalities: ["IMAGE"],
                  ...(input.aspectRatio ? { imageConfig: { aspectRatio: input.aspectRatio } } : {}),
                },
              }),
            },
          );
        } catch (e) {
          failures++;
          lastStatus = 0;
          if (failures >= 2) continue outer;
          continue;
        }
        if (!res.ok) {
          lastStatus = res.status;
          if (res.status === 429) {
            sawQuota = true;
            moveToNextKey = true;
            break; // next key — same quota pool behaviour per key
          }
          if (res.status === 404) break; // next model
          failures++;
          if (failures >= 2) break;
          continue;
        }
        const data = (await res.json().catch(() => null)) as GeminiImageResponse | null;
        const found = parseImageResponse(data);
        if (!found.length) {
          failures++;
          if (failures >= 2) break;
          continue;
        }
        images.push(...found.slice(0, input.count - images.length));
        failures = 0;
      }
      if (images.length >= input.count) break outer;
    }
    if (images.length >= input.count) break;
  }

  if (!images.length) {
    if (sawQuota) {
      throw new Error(
        "Image generation quota is exhausted right now (free-tier daily limit on these keys). Please try again later.",
      );
    }
    throw new Error(
      `Image generation failed${lastStatus ? ` (${lastStatus})` : ""}. Please try again.`,
    );
  }
  return images;
}
