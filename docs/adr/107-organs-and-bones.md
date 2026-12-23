# ADR 107: Organs and bones in Studio

- Date: 2026-12-23
- Status: accepted (step 5.7 of `docs/PLAN-OPEN-NOTES.md`, M15 item 16)

## Problem
Sheets and races name a skeleton and organs (a second heart, a mana core, a dragon heart), but they were words only.

## Decision
1. **Our own models** (`make_inner.py`): ten bones and nine organs, made by Blender from code when first needed, like the horns and tails (ADR 100). Clear shapes,
   not a medical atlas. No download, no licence.
2. **On the character's own joints.** Long bones are stretched from joint to joint; ribs, hips and skull are sized by the shoulders, hip joints and eyes. Fine and heavy
   skeletons change the thickness. Bodies without bones get none, and a sentence says so.
3. **Which organs:** a human's, then the race's, overlays' and the sheet's own list, which wins. A place for each on a unit body is in `inside.cjs`.
4. **Solid, yet seen through the skin.** The material moves each point half the way to the camera. On the screen it stays in place, but it now lies in front of the
   skin, and bones still hide what is behind them. The body is not opened or made see-through, and the base clothing stays.
5. **One rule for everything drawn over the body** (`body_cut.keep`): scales, aura and veil draw the mesh a second time, so they must leave out what was cut away. Before,
   an aura or full scales brought the human legs back on a snake body.

## Rejected
- Switching off the depth test, as for the channels: ribs, lungs and spine would show through each other.

## Known limits
- No bones in tails, wings, animal heads and lower bodies of other creatures.
- No reproductive organs, on purpose (no explicit anatomy, HANDOFF-BUILDERS Part 0).
- The shadow side is not lit by the stage's lamps.
