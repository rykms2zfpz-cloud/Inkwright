# ADR 110: A figure beside the sheet, without Unreal

- Date: 2026-12-23
- Status: accepted (step 5.7 of `docs/PLAN-OPEN-NOTES.md`, M15 item 17)

## Problem
Only authors with Unreal Engine saw their characters. Everyone else moved sliders on the Body tab and saw nothing.

## Decision
1. **A body in the app.** MakeHuman's base mesh and body shapes are CC0. `tools/makehuman-to-figure/convert.mjs` turns them into `src/figure/body.bin` (1.3 MB). The
   plan wanted a release file downloaded at first use; at this size it ships with the app, works offline and needs no download code.
2. **No three.js.** The plan named it. One mesh with one light setup is about 100 lines of WebGL (`src/figure/draw.js`), so the app stays 700 kB smaller, as with the globe
   (ADR 080) and the map (ADR 086). The start-up code doesn't grow: the figure belongs to the Cast view's chunk.
3. **The sheet decides** (`electron/studio/figure.cjs`): sex, age against the race's life span, height, weight, muscle, fat, the seven proportions, skin, eyes, and hair as none,
   short or long. The race presets already had MakeHuman values that nothing used. Weight that muscle doesn't explain also lowers the muscle value, because MakeHuman
   draws fat as "heavy, with little muscle".
4. **Adults only, and closed by default.** Under 18, or without an age in numbers, the window gets a sentence and no values. The file holds adult shapes only.
5. **Always dressed.** A T-shirt and shorts are cut from MakeHuman's own clothing shape. The skin under them is not in the file, so there is nothing below them to show.
6. **It draws only on a change**, so there is nothing to pause while the graphics card writes or paints.

## Not in it
Ears, horns, tails, wings and other lower bodies: those are Blender models for Studio. The figure says so. It doesn't move, and the face is the same for everyone of an age and sex.

## Tests
`test/figure.test.mjs` (adults only, no skin under the clothes, right height for all races, weight, age, proportions, colours) and the Studio bar's end-to-end test.
