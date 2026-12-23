# ADR 113: 3D titles for covers, made by Blender

- Date: 2026-12-23
- Status: accepted (author, 23 Dec: "i wonder if it would be better to use blender for the kdp covers etc instead of comfyui? you dont need to do it if you think it is not better but if it can improve something then please add it")

## Problem
Fantasy and LitRPG covers often have a title in metal, stone or ice. Image models write letters badly, and flat type with a shadow cannot look like that.
Blender does not paint pictures, so it cannot replace ComfyUI. It can make the letters.

## Decision
1. **ComfyUI keeps painting the picture; Blender makes the title.** "Lettering" in the Cover studio: flat (as before, the default) or one of six materials.
2. **One script** (`resources/blender/title3d.py`), no textures, no downloads: letters with a rounded edge, materials from noise, three lamps, a transparent background.
   It tries every line break and takes the one with the largest letters. Cycles on the graphics card, 6 to 9 seconds on the author's PC, on the processor without one.
3. **Blender is found, not installed** (Program Files, or `blenderPath`); 4.2 is the oldest. It starts with `--factory-startup`, so the author's add-ons and settings stay
   out. The title travels in a JSON file in a temp folder, never on the command line.
4. **The picture belongs to a title and a material** (`title3d.key`). If either changes, the preview says so and the export refuses.
5. **It is a file of the author's**: `Upload/Covers/<title> - 3D title <material>.png`, ready for banners too. `cover.json` gets `titleLook` and `title3d`; older versions ignore them.
   Only a PNG directly in that folder is ever read back.
6. **Own font file** `Cinzel-Title.ttf`, made by `tools/title-font/make.py`: Cinzel at weight 800 without overlaps and with narrow notches rounded. With the original,
   the edge shot out of the waist of the B. The tool refuses a letter that lost surface or a hole.
7. **The checks stay**: contrast uses the average colour of the letters, and the title keeps KDP's distance to the cut edge on every trim size.

## Consequences
- 3D lettering is not AI-made, so it changes nothing in the AI disclosure.
- Letters Cinzel does not have come from Blender's own font.
- Tests never start Blender. A new Blender version can break the script: then the page says so and flat lettering still works.
- A 3D book for ads could use the same way.
