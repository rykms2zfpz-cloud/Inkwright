# ADR 016: character portraits, image safety and the gallery

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 5.3–5.6 (M8): portraits of the cast from the Story Bible, a style preset per novel (Part 14: painterly
fantasy), provenance sidecars, a gallery with a canonical reference per character, and image safety (adults only,
SFW, no real people), with the non-commercial models hidden when the author monetizes.

## Decision
- Workflow templates in `resources/comfy-workflows/` (API format, `{{placeholders}}`; a whole-value placeholder keeps
  its type). Each declares its node list and custom nodes; a test checks every node is declared. They end in
  `PreviewImage`, so ComfyUI keeps only a temp copy; the picture is saved into the novel.
  - `portrait-sdxl` (core nodes only) and `portrait-zimage-gguf` (needs ComfyUI-GGUF's `UnetLoaderGGUF`, Qwen3-4B
    text encoder, Flux VAE; checked live).
- `resources/image-models.json`: known models with match, template, defaults, styles and license. `pickModel` takes
  the first installed model for the style whose custom nodes, text encoder and VAE are there, skipping non-commercial
  ones when monetizing. A license of `check` (anime fine-tunes not verified yet) is shown as "check before publishing".
- `electron/comfy/art.cjs`, fail closed: a portrait needs a Story Bible character with a numeric age ≥ 18 and a look;
  the prompt never contains the name or chapter prose; the whole positive prompt (look + the author's extra words)
  is refused on sexual wording, on any minor-gate signal (`minorGate.scan`: school, teen, child, ages under 18), or on
  real-person wording ("looks like", "photo of First Last"). A fixed negative prompt adds nsfw/child terms.
- Saved as `Art/Characters/<safeName>/<date> seed <n>.png` (never over an existing file) plus a sidecar JSON with
  prompt, negative, seed, model, license, template, workflow hash, image hash, `provenance: 'ai-generated'`.
  "Use as reference" copies it to `ref.png` (+ `ref.json` with the source) and sets `image` on the codex entry.
- The Images view (its own menu entry), Settings › Images (folder, address), jobs `comfy` and `image` in
  the shared GPU queue.

## Consequences
- The real-person check is a heuristic; it stops the obvious cases, not every name.
- Mature images stay off in v1 (HANDOFF 0.3); there is no switch for them.
- Checked live: Z-Image Turbo painterly 24 s, Nova Anime XL 16 s, Juggernaut XL 15 s at 832×1216 on the RTX 3080 Ti.
