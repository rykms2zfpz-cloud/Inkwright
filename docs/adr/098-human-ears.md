# ADR 098: No human ears under animal ears

- Date: 2026-12-23
- Status: accepted (step 5.6 of `docs/PLAN-OPEN-NOTES.md`)

## Problem
Cat, wolf and rabbit ears sit on top of the head, so the character had four ears.

## Decision
1. **The skin material moves the ears in**, on a copy of MetaHuman's own head material (the way ADR 061's body cut does it). Each ear shrinks to a small spot on the
   side of the head and the skin around it stretches over the place. The character asset is not changed; without animal ears it wears its own material again.
2. The skin layers (scales, bark, stone …) use the same move, and draw their pattern at the moved place, so it is even there too.
3. The place and size come from the character's own ear and eye bones.
4. **Inkwright says what Studio could not do.** Problems with the body, ears, layers, glow and hair were written into Studio's report but never shown.

## Rejected
- Sculpting the face: MetaHuman keeps ears within human limits.
- Cutting the ears out like the legs: the hole shows the inside of the head.

## Known limits
- On bare skin a faint line stays on the cheek, where MetaHuman's texture has the edge of the ear.
- An exported character (USD) still has the human ears: the move is in the material, not in the mesh.
