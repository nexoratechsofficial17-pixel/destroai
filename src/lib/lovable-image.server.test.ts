import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateImage } from "@lovable.dev/ai-gateway";
import { generateLovableImages } from "./lovable-image.server";

vi.mock("@lovable.dev/ai-gateway", () => ({ generateImage: vi.fn() }));

describe("generateLovableImages", () => {
  beforeEach(() => vi.resetAllMocks());

  it("requests an image model and passes the reference and aspect ratio", async () => {
    vi.mocked(generateImage).mockResolvedValue({
      created: 1,
      data: [{ b64_json: "aGVsbG8=" }],
    });
    const images = await generateLovableImages({
      prompt: "A lighthouse",
      count: 1,
      aspectRatio: "16:9",
      referenceImage: { mimeType: "image/png", data: "cmVm" },
    });
    expect(generateImage).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "google/gemini-3.1-flash-image",
        generationConfig: { imageConfig: { aspectRatio: "16:9" } },
        contents: [{ role: "user", parts: [
          { inlineData: { mimeType: "image/png", data: "cmVm" } },
          { text: "A lighthouse" },
        ] }],
      }),
      undefined,
    );
    expect(images).toEqual([{ dataUrl: "data:image/png;base64,aGVsbG8=", mimeType: "image/png" }]);
  });

  it("reports an empty provider response", async () => {
    vi.mocked(generateImage).mockResolvedValue({ created: 1, data: [] });
    await expect(generateLovableImages({ prompt: "A tree", count: 1 })).rejects.toThrow(
      "no usable image",
    );
  });

  it("keeps completed images if a later request fails", async () => {
    vi.mocked(generateImage)
      .mockResolvedValueOnce({ created: 1, data: [{ b64_json: "aGVsbG8=" }] })
      .mockRejectedValueOnce(new Error("unavailable"));
    expect(await generateLovableImages({ prompt: "A tree", count: 2 })).toHaveLength(1);
  });
});
