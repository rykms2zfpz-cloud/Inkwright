# ADR 029: Story moments with reference pictures (FLUX.2 [klein] 4B)

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 5.3/5.4: a character should look the same in every picture. Since ADR 016 a portrait can be made the
character's reference (`Art/Characters/<name>/ref.png`), but nothing used it: story moments described people in words
only, so faces changed from scene to scene. The author approved downloading one model for this (2026-12-06).

Options checked: IP-Adapter / InstantID (SDXL only, extra custom nodes and CLIP-vision models, InstantID weights are
non-commercial), Qwen-Image-Edit (20 B, too large for 12 GB without heavy quantising), FLUX.1 Kontext [dev]
(non-commercial), FLUX.2 [klein] 4B (Apache-2.0, multi-reference editing built in, runs on 12 GB, core ComfyUI nodes
since 0.3.7x: `ReferenceLatent`, `EmptyFlux2LatentImage`, `Flux2Scheduler`).

## Decision
- Catalog entry `flux2-klein-4b` of a new kind `reference`, files from Comfy-Org/Flux-2-Klein-4B with SHA-256
  (diffusion model 7.75 GB, flux2-vae 336 MB). The text encoder is the Qwen3-4B one Z-Image already uses.
- Reference models are never picked for ordinary pictures (`runnable` keeps the kinds apart), and their template
  lists every node it needs (`checkNodes`), so an older ComfyUI just doesn't offer them.
- `renderMoment` passes the reference pictures of the moment's cast (up to three). With a reference model installed,
  each picture is uploaded as `reference N.png` (no names), scaled to about 1 MP, VAE-encoded and chained onto both
  sides of the guidance with `ReferenceLatent`, like ComfyUI's own "Image Edit (Flux.2 Klein)" blueprint. The
  prompt stays the same (people described, never named) plus one sentence asking to keep the faces.
- Distilled settings: 4 steps, CFG 1, euler.
- The sidecar lists the references used (character, file, SHA-256); without a reference model it says the people
  were described only. All safety gates run before anything is sent, as for every picture.

## Consequences
- Faces carry over only from pictures Inkwright itself made and the author picked as reference.
- Covers and portraits do not use references yet; a cover with named characters is the next obvious use.
