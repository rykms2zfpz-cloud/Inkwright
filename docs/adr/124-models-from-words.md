# ADR 124: 3D models from words or a picture

- Date: 2026-12-24
- Status: accepted (step 5.7 of `docs/PLAN-OPEN-NOTES.md`, M15 item 15a, decided by the author on 16 December)

## Problem
Things and creatures of the author's own (a special horn, a beast, a relic) need a 3D model before Studio can show them, and making one by hand in Blender takes skill and hours.

## Decision
1. **TRELLIS.2 in the author's own ComfyUI.** Its nodes are part of ComfyUI since 0.34, so there is no add-on. MIT licence; Hunyuan3D is not allowed in the EU, and Tripo is a cloud service.
   The picture reader inside it is Meta's DINOv3, which has a licence of its own; the note beside each model names every file used.
2. **Words first.** The author describes one thing; Inkwright paints it alone, whole, evenly lit, in front of a plain wall, and builds from that picture. A picture of a scene gives a poor model.
3. **Only pictures Inkwright painted** (this kind, or a portrait) become models, so the picture rules hold here too: adults only, dressed, no real people, no names in prompts. If the words mean someone,
   the prompt always says "an adult, fully dressed". A portrait is checked against the character's age again, because it may have changed. Pictures from outside are refused.
4. **Result:** `Art/3D/<title>.glb` with 100,000 triangles and a 2048 texture, never over an older one, and a note `<title>.model.json` (picture, seed, files, licence, "ai-generated").
5. **A small viewer of our own** (`src/glb.js`), which reads only what Inkwright itself writes: one piece with one picture. No 3D library is added. The window gets the bytes through a checked handler; the page rules (ADR 067) stay as they are.
6. **A start, not a finished part.** The model has no skeleton. To use it in Studio, register it under Cast › 3D models as "Made from a picture by an AI model"; that form checks the file, its size and the licence as for any other model.
   Tried in Unreal 5.9: the dragon as a whole body without bones stands on the stage in its colours, at the character's height. The horn as a body part is a metre wide and hangs by its middle, so a part first needs its size and zero point set in Blender.
7. **Less detail when the card is full.** A bushy fox tail ran out of memory once (18 GB wanted) and took 290 s the next time, with patchy fur. Building from the stage before the finest one took 46 s and looked better;
   the dragon took 21 s and looked almost the same. So the author can tick "Less detail", and after an "out of memory" Inkwright does it by itself.

## Checked with the real programs
ComfyUI 0.44 on a 12 GB card (its makers recommend 24): a horn in 66 s, a dragon in 34 s, a knight in 38 s, up to 10.5 GB of graphics memory in use. Painting adds about 20 s. From words alone: a lantern, a marble statue and a wolf; the six-legged wolf got four legs, because the picture model paints it so. All open in Blender 5.3 with colours, and their backs, which the picture does not show, make sense.

## Left out
Fitting a made horn, tail or wing to the body in Studio by itself: from words, a pair of horns comes with a ram's whole head, so there is often no clean part to fit. (Wings came with an angel until "angel wings" stopped counting as a person.)
CC5 characters need no new code: an FBX from Character Creator 5 can already be registered (ADR 061). Reallusion's Auto Setup plugin needs the author's own licence and is not used, because the author chose Blender only (D11).
