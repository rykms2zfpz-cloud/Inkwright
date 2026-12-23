# ADR 096: Click body parts on the 3D model to give them a race

- Date: 2026-12-23
- Status: accepted (step 5.5 of `docs/PLAN-OPEN-NOTES.md`; extends ADR 048 and 056)

## Problem
In Studio a chimera's body parts could only be set with one dropdown per part. The plan asked for clicking the model.

## Decision
1. **Shapes to click on.** While "Click body parts to give them" on the Choices panel names a race, tinted shapes lie over the character on the stage, one per
   body part, in the colour of the race the part comes from (`region_paint.py`). Unreal does the clicking: it selects the shape, a tick sees the selection.
   Horns, tails, wings and other attached parts can be clicked themselves.
2. **A click only turns the panel's own dropdown.** Checking, saving and reshaping stay as in ADR 056. A second click gives the part back to the base body.
3. **The race must be in "Races and shares"**; if not, the panel says so. Adding it silently would change the stats.
4. **The shapes multiply what lies behind them**, like coloured glass. A tint with light of its own vanished on bright skin or turned white, by the camera's exposure.

Rejected: working out the body part from the point that was hit. Unreal's Python gives no click position in the editor's viewport, and the MetaHuman's meshes have no
collision to trace against.

## Known limits
- The shapes are in Studio's main view, not in MetaHuman Creator's own window.
- Skin, bones, organs, blood and channels have no place on the body: they keep their dropdowns.
- A model that stands in for the whole character (ADR 094) has no body parts to click.
