# ADR 106: The inside of a character in Studio

- Date: 2026-12-23
- Status: accepted (step 5.7 of `docs/PLAN-OPEN-NOTES.md`, M15 item 16)

## Problem
`anatomy.json` describes ten channel layouts as points on a unit body, but nothing showed them.

## Decision
1. **Inkwright picks the layout** (`electron/studio/inside.cjs`): the sheet's, else the power system's, else the race's. It leaves out points on a tail or wings
   the character doesn't have and uses the sheet's own channel widths. Studio gets points and lines, no text.
2. **Studio places them on the character's bones** (`inner_layers.py`). Points on the trunk go by height, those on limbs on the joints. A line to a hand runs down
   the arm, one to a sole down the leg, so it fits every body. The pieces hang on the bones and move with them.
3. **The light is drawn over the body**, which gets a dark veil. The body is not made see-through: the base clothing stays on and visible.
4. **It is a view, not a fact about the character**: the tick next to Show in Studio is not saved on the sheet.

## Known limits
- Scales, bark and an aura use the same overlay slot as the veil, so they are hidden while the channels show.
- A creature or body model that stands in for the whole character has no channels.
- Blocked or burned channels (the layout's conditions) are not shown yet.
