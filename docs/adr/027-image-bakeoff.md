# ADR 027: Image bake-off

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 5.3: let the author pick a style preset per novel "and run an image bake-off like the voice bake-off";
Part 5.2: on the Ampere RTX 3080 Ti (no FP8 speed-up) speed should be tested in the bake-off. Until now Inkwright
picked the first installed catalog model for a style; the author had no say and no comparison.

## Decision
- `electron/comfy/imageBakeoff.cjs`, built like the voice bake-off (ADR 012): one art style, 2–4 installed models that
  can paint it (`art.runnable`: files, nodes and template present; non-commercial hidden when monetizing), 1–3
  pictures each (2 by default) with the same seeds, one model after the other so each loads once, through the GPU
  queue (Ollama unloaded first). Pairs only between different models for the same seed; sides and order random;
  the progress line and the blind view carry no model names.
- Subjects: four built-in ones (a character, a landscape, a busy place, a creature: adults, no names, SFW, checked by
  the image safety words in a test) or the author's own description, refused by the same rules as portraits.
  Each model gets the prompt in its own way (sentences or tags) with the style's lead line and the usual negative.
- Storage: the profile (`<profile>/image-bakeoff/<run>.json`, `<run>/eN.png`, `elo.json`), because the models belong
  to the PC. Test pictures never go into a novel's `Art/`. The image Elo is separate from the voice Elo
  (K 32, start 1000, `bakeoff.updateElo`).
- Standings: wins, Elo, seconds per picture (the first picture of a model includes loading it) and license. The winner
  can be made to go first for its style (`settings.imageModels[style]`); `art.pickModel` tries it first and falls
  back to the catalog order when it is not installed or doesn't fit the style. Portraits, moments, covers and the
  Images status all use it.
- Live on this PC (ComfyUI 0.44.0, RTX 3080 Ti): Z-Image Turbo GGUF and Juggernaut XL, 4 pictures in about 70 s
  (Z-Image 24 s / 20 s, Juggernaut 16 s / 9 s, first picture with loading).

## Consequences
- Old runs and their pictures stay in the profile; nothing cleans them up yet (each run is a few MB).
- A model that later disappears keeps its Elo; it simply isn't offered.
