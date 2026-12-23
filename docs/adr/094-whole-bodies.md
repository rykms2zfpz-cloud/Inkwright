# ADR 094: Whole bodies and creatures on Studio's stage

- Date: 2026-12-23
- Status: accepted (step 5.2 of `docs/PLAN-OPEN-NOTES.md`; extends ADR 061)

## Problem
A model registered as a whole body or a creature was sent and imported, but never shown.

## Decision
The model for the character's main race is shown in one of two ways, by its bones:
1. **On MetaHuman's body skeleton: worn.** It follows the character's bones and is seen in place of the MetaHuman body, which is hidden but keeps moving.
   Head, hair, horns, wings and tails stay. Lower bodies, special feet and fur grown on the hidden skin are left out.
2. **With its own bones, or none: a stand-in.** It takes the place of the whole character, on the floor, and no parts are attached. A *body* is made as tall
   as the character. A *creature* keeps the size it was made in, because a sheet's height says little about a wolf or a dragon.

Without textures of its own it is painted in the character's skin colour. Of several models for one race the newest is used. The MetaHuman character itself is not
changed, so removing the model brings the old look back.

## Known limits
- The seam between a worn body and the MetaHuman's neck shows unless the model was made for it.
- Slider changes in Studio don't shape a registered body; a worn one only follows the bones.
- Export and turntable still use the MetaHuman character, not the stand-in.
