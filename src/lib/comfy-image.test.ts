import { afterEach, describe, expect, it, vi } from "vitest";
import { comfyWorkflow, generateComfyImages } from "./comfy-image.server";

afterEach(() => vi.unstubAllGlobals());

describe("local ComfyUI images", () => {
  it("builds a single-image checkpoint workflow", () => {
    const graph = comfyWorkflow("mountains", "model.safetensors", "4:3", 123);
    expect(graph["1"].inputs.ckpt_name).toBe("model.safetensors");
    expect(graph["2"].inputs.text).toBe("mountains");
    expect(graph["4"].inputs).toEqual({ width: 512, height: 384, batch_size: 1 });
    expect(graph["5"].inputs.seed).toBe(123);
  });
  it("returns the saved image from the completed local job", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ CheckpointLoaderSimple: { input: { required: { ckpt_name: [["model.safetensors"]] } } } }))
      .mockResolvedValueOnce(Response.json({ prompt_id: "job" }))
      .mockResolvedValueOnce(Response.json({ job: { outputs: { "7": { images: [{ filename: "image.png", subfolder: "", type: "output" }] } } } }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } }));
    vi.stubGlobal("fetch", fetchMock);
    const images = await generateComfyImages({ prompt: "mountains", count: 1 });
    expect(images[0]?.dataUrl).toBe("data:image/png;base64,AQID");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
  it("explains unsupported reference editing", async () => {
    await expect(generateComfyImages({ prompt: "edit", count: 1, referenceImage: { mimeType: "image/png", data: "AA==" } }))
      .rejects.toThrow("text-to-image only");
  });
});
