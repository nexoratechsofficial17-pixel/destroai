import { generateImage } from "@lovable.dev/ai-gateway";
import type { GeneratedImage, GenerateImagesInput } from "./gemini-image.server";

/** Generate images through the Gateway's image surface. */
export async function generateLovableImages(
  input: Pick<GenerateImagesInput, "prompt" | "count" | "aspectRatio" | "referenceImage">,
  signal?: AbortSignal,
): Promise<GeneratedImage[]> {
  const images: GeneratedImage[] = [];
  const parts = [
    ...(input.referenceImage
      ? [{ inlineData: { mimeType: input.referenceImage.mimeType, data: input.referenceImage.data } }]
      : []),
    { text: input.prompt },
  ];

  for (let i = 0; i < input.count; i++) {
    try {
      const result = await generateImage(
        {
          model: "google/gemini-3.1-flash-image",
          contents: [{ role: "user", parts }],
          ...(input.aspectRatio ? { generationConfig: { imageConfig: { aspectRatio: input.aspectRatio } } } : {}),
        },
        signal ? { signal } : undefined,
      );
      const image = result.data?.[0];
      const url = image?.b64_json ? `data:image/png;base64,${image.b64_json}` : image?.url;
      if (!url || !/^(data:image\/(png|jpeg|webp);base64,|https:\/\/)/i.test(url)) {
        throw new Error("The image provider returned no usable image.");
      }
      const mimeType = url.match(/^data:(image\/[^;]+);/i)?.[1] ?? "image/png";
      images.push({ dataUrl: url, mimeType });
    } catch (error) {
      if (images.length) break;
      throw error;
    }
  }
  return images;
}
