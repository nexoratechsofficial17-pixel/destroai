import { afterEach, describe, expect, it, vi } from "vitest";
import { generateGeminiImages, parseImageResponse, IMAGE_MODELS } from "./gemini-image.server";

function imageResponse(data = "QUJD", mimeType = "image/png"): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType, data } }] } }],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseImageResponse", () => {
  it("extracts inlineData images as data URLs", () => {
    const images = parseImageResponse({
      candidates: [
        {
          content: {
            parts: [
              { text: "here you go" },
              { inlineData: { mimeType: "image/jpeg", data: "QUJD" } },
              { inlineData: { data: "REVG" } },
            ],
          },
        },
      ],
    });
    expect(images).toEqual([
      { dataUrl: "data:image/jpeg;base64,QUJD", mimeType: "image/jpeg" },
      { dataUrl: "data:image/png;base64,REVG", mimeType: "image/png" },
    ]);
  });

  it("returns [] for empty/garbage payloads", () => {
    expect(parseImageResponse(null)).toEqual([]);
    expect(parseImageResponse({})).toEqual([]);
  });
});

describe("generateGeminiImages", () => {
  it("generates the requested count on the first working key+model", async () => {
    const fetchMock = vi.fn(async () => imageResponse());
    vi.stubGlobal("fetch", fetchMock);

    const images = await generateGeminiImages({
      prompt: "a red square",
      count: 2,
      aspectRatio: "16:9",
      keys: ["k1"],
    });

    expect(images).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(IMAGE_MODELS[0]);
    const sent = JSON.parse(init.body as string) as {
      generationConfig?: { responseModalities?: string[]; imageConfig?: { aspectRatio?: string } };
    };
    expect(sent.generationConfig?.responseModalities).toEqual(["IMAGE"]);
    expect(sent.generationConfig?.imageConfig?.aspectRatio).toBe("16:9");
  });

  it("rotates to the next key on quota (429)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("quota", { status: 429 }))
      .mockResolvedValueOnce(imageResponse());
    vi.stubGlobal("fetch", fetchMock);

    const images = await generateGeminiImages({ prompt: "x", count: 1, keys: ["k1", "k2"] });
    expect(images).toHaveLength(1);
    const [firstUrl] = fetchMock.mock.calls[0] as unknown as [string];
    const [secondUrl] = fetchMock.mock.calls[1] as unknown as [string];
    expect(firstUrl).toContain("key=k1");
    expect(secondUrl).toContain("key=k2");
  });

  it("puts the reference image first for image-to-image", async () => {
    const fetchMock = vi.fn(async () => imageResponse());
    vi.stubGlobal("fetch", fetchMock);

    await generateGeminiImages({
      prompt: "make it sunset",
      count: 1,
      keys: ["k1"],
      referenceImage: { mimeType: "image/png", data: "UkVG" },
    });

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const sent = JSON.parse(init.body as string) as {
      contents: { parts: Record<string, unknown>[] }[];
    };
    expect(sent.contents[0]!.parts[0]).toEqual({
      inlineData: { mimeType: "image/png", data: "UkVG" },
    });
    expect(sent.contents[0]!.parts[1]).toEqual({ text: "make it sunset" });
  });

  it("throws a clear quota error when every key is exhausted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("quota", { status: 429 })),
    );
    await expect(
      generateGeminiImages({ prompt: "x", count: 1, keys: ["k1", "k2"] }),
    ).rejects.toThrow(/quota is exhausted/i);
  });
});
