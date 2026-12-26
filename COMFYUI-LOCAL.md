# Local ComfyUI image generation

Destro's Image Studio can send text-to-image jobs to ComfyUI on the same computer. The local provider does not call the hosted image providers.

## Setup

1. Install ComfyUI using the [official Windows guide](https://docs.comfy.org/installation/comfyui_portable_windows). Choose the package for your GPU. ComfyUI Desktop is also available through the official site.
2. Install a compatible Stable Diffusion checkpoint in ComfyUI's models/checkpoints directory. A smaller SD 1.5 checkpoint is a reasonable starting point for low VRAM. Follow the model's license and the ComfyUI instructions.
3. Start ComfyUI and confirm its page opens at http://127.0.0.1:8188.
4. Start Destro from its project directory with npm run dev, then open http://localhost:8080/images.
5. Select ComfyUI local, enter a prompt, and generate. The first run can take longer while the model loads.

Destro chooses the first available checkpoint. To select a specific installed checkpoint, set COMFYUI_CHECKPOINT to its exact filename in the server environment before starting Destro.

This integration uses a standard checkpoint workflow at modest resolutions. Local reference-image editing is not available yet. A hosted Destro deployment cannot reach the ComfyUI instance on your PC through its own localhost address.
