# ADR 015: ComfyUI client and the shared GPU queue

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 5.1, 5.4 step 3 and 5.5 (M8): find a local ComfyUI, read its models, run workflows, and share the 12 GB
card with Ollama. The author's PC has ComfyUI 0.44.0 (a venv install, started by a .bat) and Ollama.

## Decision
- `electron/comfy/client.cjs`, no packages (Node's fetch and WebSocket):
  - `detect`: a folder with `main.py` and a `venv`/`.venv` Python, a portable folder with `python_embeded`, and
    ComfyUI Desktop's `%APPDATA%\ComfyUI\config.json` `basePath`. `commonFolders` looks at `X:\*comfy*` and one
    level below common parents (`X:\StableDiffusion\ComfyUI`).
  - `probe` (`/system_stats`): version, GPU, VRAM; `openToNetwork` when started with `--listen` without a host or
    with a non-loopback host. Any base URL that is not this PC is refused (ComfyUI has no authentication).
  - `models` (`/object_info`): file lists from the loader nodes, both input formats (`[list, opts]` and
    `["COMBO", {options}]`); GGUF UNets included when the GGUF node is installed.
  - `run`: WebSocket first, then `POST /prompt` with the client id; progress, error and interruption from the socket,
    with `/history/<id>` polled every 2 s as a backup; images fetched with `/view`. Cancel calls `/interrupt`.
  - `start`: the install's Python with `main.py --listen 127.0.0.1 --port N --disable-auto-launch`, hidden; stopped
    with its whole process tree when Inkwright quits.
- `electron/comfy/gpuQueue.cjs`: one queue for heavy GPU work. A ComfyUI job first unloads every Ollama model, then
  runs, then calls `/free` (`unload_models`, `free_memory`) even when it failed; a failed job never blocks the queue.

## Consequences
- Tests use a fake ComfyUI (`test/fakes/comfy.mjs`) with a minimal WebSocket server; checked live on the author's
  PC (found the install, started it, listed 10 checkpoints / 12 diffusion models / 3 LoRAs, rendered an 832×1216
  SDXL portrait in 15 s, freed and stopped it).
- `/free` is handled by ComfyUI between jobs, so VRAM is released a moment after the call, not at once.
