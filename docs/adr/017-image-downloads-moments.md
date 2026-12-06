# ADR 017: image model downloads and story moments

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 5.2 (download models into ComfyUI with resume, free-disk and SHA-256 checks; gated models by hand;
license and size shown first) and Part 5.4 step 1 (pictures of impactful story moments the author approves).

## Decision
- `electron/comfy/download.cjs`: https from huggingface.co only; `<file>.inkwright-part` with a `Range` request to
  resume (a server that answers 200 starts over); free space checked first (file + 0.5 GB); the file gets its real
  name only after its size and SHA-256 match, otherwise it is deleted. Target is `<ComfyUI>/models/<folder>/` with
  an allow-list of folders. A file already there with the right size is skipped. Gated models (FLUX.1 dev and
  schnell need a login and a license click) are "Download by hand".
- Catalog: `z-image-turbo` (Comfy-Org's int8 diffusion model, Qwen3-4B fp8 text encoder, Flux VAE; 12.2 GB; hashes
  and sizes read from the Hugging Face API) with a core-nodes-only template `portrait-zimage`. The Images view lists
  the models for the style (installed / Download with size / by hand) and asks with size and license first.
- Moments: accepted roadmap `event` nodes, with their `involves` characters and `at` place. Never from a chapter
  marked explicit; nothing if the explicit list is damaged. Every person in a moment must be an adult in the Story
  Bible (numeric age ≥ 18 and a look); names and aliases in the event text become "the N-year-old", and each person
  is described by age and look. Landscape (the template's size turned), saved in `Art/Chapters/<chapter>/` with a
  sidecar (`kind: 'moment'`, event id, cast). Rendering is always the author's click; nothing renders by itself.
- Not done yet (later M8/M10 work): scenes that use the character reference image (needs an edit/IP-Adapter model),
  Claude-written image prompts, image-to-video clips.

## Consequences
- The core Z-Image template and the download were not run live (12 GB); the GGUF variant the author has was.
- ComfyUI rescans its model folders on the next job, so no restart or refresh call is needed.
