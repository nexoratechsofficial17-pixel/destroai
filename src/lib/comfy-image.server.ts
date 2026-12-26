import type { GeneratedImage, GenerateImagesInput } from "./gemini-image.server";
import type { ImageAspectRatio } from "./image-options";

const COMFY = "http://127.0.0.1:8188";
const sizes: Record<ImageAspectRatio, [number, number]> = {
  "1:1": [512, 512], "16:9": [576, 320], "9:16": [320, 576],
  "4:3": [512, 384], "3:4": [384, 512],
};

export function comfyWorkflow(prompt: string, checkpoint: string, ratio: ImageAspectRatio, seed: number) {
  const [width, height] = sizes[ratio];
  return {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: checkpoint } },
    "2": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["1", 1] } },
    "3": { class_type: "CLIPTextEncode", inputs: { text: "", clip: ["1", 1] } },
    "4": { class_type: "EmptyLatentImage", inputs: { width, height, batch_size: 1 } },
    "5": { class_type: "KSampler", inputs: {
      model: ["1", 0], positive: ["2", 0], negative: ["3", 0], latent_image: ["4", 0],
      seed, steps: 20, cfg: 7, sampler_name: "euler", scheduler: "normal", denoise: 1,
    } },
    "6": { class_type: "VAEDecode", inputs: { samples: ["5", 0], vae: ["1", 2] } },
    "7": { class_type: "SaveImage", inputs: { images: ["6", 0], filename_prefix: "Destro" } },
  };
}

export async function comfyCheckpoints(signal?: AbortSignal): Promise<string[]> {
  let response: Response;
  try {
    response = await fetch(COMFY + "/object_info/CheckpointLoaderSimple", {
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000),
    });
  } catch {
    throw new Error("ComfyUI is not running on this computer at http://127.0.0.1:8188.");
  }
  if (!response.ok) throw new Error("ComfyUI could not list checkpoints.");
  const info = await response.json() as {
    CheckpointLoaderSimple?: { input?: { required?: { ckpt_name?: [string[]] } } };
  };
  return info.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] ?? [];
}

type ComfyHistory = Record<string, {
  status?: { status_str?: string; completed?: boolean };
  outputs?: Record<string, { images?: { filename: string; subfolder: string; type: string }[] }>;
}>;

export async function generateComfyImages(input: GenerateImagesInput, signal?: AbortSignal): Promise<GeneratedImage[]> {
  if (input.referenceImage) throw new Error("Local ComfyUI currently supports text-to-image only. Remove the reference image.");
  const checkpoints = await comfyCheckpoints(signal);
  const preferred = process.env["COMFYUI_CHECKPOINT"]?.trim();
  const checkpoint = preferred || checkpoints[0];
  if (!checkpoint || !checkpoints.includes(checkpoint))
    throw new Error("Install a compatible checkpoint in ComfyUI/models/checkpoints, then refresh ComfyUI.");
  const requestSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(900000)]) : AbortSignal.timeout(900000);
  const images: GeneratedImage[] = [];
  for (let i = 0; i < input.count; i++) {
    const seed = Math.floor(Math.random() * 0x7fffffff);
    const queued = await fetch(COMFY + "/prompt", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt: comfyWorkflow(input.prompt, checkpoint, input.aspectRatio ?? "1:1", seed) }),
      signal: requestSignal,
    });
    const job = await queued.json() as { prompt_id?: string };
    if (!queued.ok || !job.prompt_id) throw new Error("ComfyUI rejected the workflow. Check the selected checkpoint and ComfyUI console.");
    for (;;) {
      requestSignal.throwIfAborted();
      const response = await fetch(COMFY + "/history/" + encodeURIComponent(job.prompt_id), { signal: requestSignal });
      if (!response.ok) throw new Error("Could not read ComfyUI generation progress.");
      const history = await response.json() as ComfyHistory;
      const entry = history[job.prompt_id];
      if (entry?.status?.status_str === "error") throw new Error("ComfyUI could not run the workflow. Check its console for details.");
      const image = entry?.outputs?.["7"]?.images?.[0];
      if (image) {
        const params = new URLSearchParams({ filename: image.filename, subfolder: image.subfolder, type: image.type });
        const file = await fetch(COMFY + "/view?" + params, { signal: requestSignal });
        if (!file.ok) throw new Error("Could not retrieve the generated image.");
        const mimeType = file.headers.get("content-type")?.split(";")[0] || "image/png";
        const dataUrl = "data:" + mimeType + ";base64," + Buffer.from(await file.arrayBuffer()).toString("base64");
        images.push({ dataUrl, mimeType });
        break;
      }
      if (entry?.status?.completed) throw new Error("ComfyUI completed without producing an image.");
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => { requestSignal.removeEventListener("abort", abort); resolve(); }, 1500);
        function abort() { clearTimeout(timer); reject(requestSignal.reason); }
        requestSignal.addEventListener("abort", abort, { once: true });
      });
    }
  }
  return images;
}
