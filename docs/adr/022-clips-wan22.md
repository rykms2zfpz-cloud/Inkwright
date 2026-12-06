# ADR 022: Clips with Wan 2.2 image-to-video

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 5.4 (video) and M10: short animated clips where the hardware allows, from an approved still, best as
overnight jobs. This PC (RTX 3080 Ti, 12 GB) already has the Wan 2.2 14B fp8 image-to-video set with the lightx2v
4-step LoRAs, and a ComfyUI workflow the author tested (480 × 704, 81 frames, 16 fps, 4 steps split 2 + 2 over the
high-noise and low-noise models).

## Decision
- **Template** `resources/comfy-workflows/clip-wan22-i2v.json` (kind `clip`) follows that tested workflow with core
  ComfyUI nodes only (`WanImageToVideo`, `KSamplerAdvanced` × 2, `CreateVideo`, `SaveVideo` with format/codec
  `auto`, which gives MP4). ComfyUI reports the MP4 under `images` in the history, so `client.run` needs no change.
- **Files** are found by name pattern (`video.findWan`); anything missing, including the video nodes of an old
  ComfyUI, is listed in plain words. Nothing is downloaded by Inkwright for clips yet.
- **Source:** only a picture Inkwright painted (portrait, moment or cover, with its sidecar), never one tied to a
  chapter marked explicit. The picture already passed the image safety rules.
- **Movement prompt:** names (full names, aliases and first names of full names) become "the person"; the image
  safety words refuse as for pictures. The E2E test found that "she undresses" passed those words, so the shared list
  now covers undressing and "takes off her dress/shirt/…" (pictures included).
- **Size:** the picture's shape, long side 704 px, both sides multiples of 16; 3, 5 or 8 s at 16 fps (+1 frame).
- **Output:** `Art/Clips/<picture> clip seed <n>.mp4` with a sidecar (source, movement, prompt, seed, frames, models,
  license Apache-2.0, workflow hash, sha256). Never overwritten.
- **Queue:** `.margin/inkwright/clips.json`; clips render one after another, a failed one is marked and the next goes
  on. The overnight run can make the queue after its chapters (`clips: true`), with the temperature guard before each
  clip; a clip problem is a warning, never a failed night. ComfyUI gets the card through the GPU queue (Ollama
  unloaded first).
- Timeouts: 45 minutes per clip, and ComfyUI may be silent for 3 minutes (model swaps) before the job counts as lost.

## Consequences
- Checked live on the RTX 3080 Ti: a 9-frame probe in 35 s; a Z-Image portrait in 24 s and a 5 s clip from it
  (480 × 704, 81 frames, H.264, 0.9 MB) in 113 s. The frames show the woman turning toward the sea in the
  painting's style; the lantern she held fades as she turns (a model limit, not an Inkwright one).
- 8 s clips and larger sizes may not fit every card; the length choice is capped at 8 s.
