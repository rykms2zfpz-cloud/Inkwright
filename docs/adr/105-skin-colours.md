# ADR 105: Skin colours no human has

- Date: 2026-12-23
- Status: accepted (step 5.6 of `docs/PLAN-OPEN-NOTES.md`)

## Problem
MetaHuman paints human skin tones only. Goblins had green ears on brown skin, and a note told the author that green skin comes later.

## Decision
1. **Tint MetaHuman's own skin.** Its material has a saturation and a colour multiplier for the whole skin. Studio starts from a pale tone, takes the saturation out
   and multiplies to the wanted colour (`skin_tint.py`). Pores, lips and shading stay. The factors were measured from the base colour, not guessed: green asked for
   as 90, 138, 74 comes out as 89, 138, 76.
2. **The base clothing keeps its colour**: MetaHuman paints it in after this step. Checked by render for eight colours, grey among them.
3. **Under a pattern** (scales, stone …) grey skin gets a touch of warmth. The layers know the clothing by its grey and draw nothing there; that rule is unchanged.
   Its area now reaches up to the shoulder straps, which scales used to cover.

## Rejected
- Painting the colour on as another skin layer: it hides pores and lips and needs its own rules for eyes and mouth.

## Known limits
- One colour for the whole skin: no pale belly or darker back.
- Hands, soles and lips differ less than on human skin.
- With scales on a wide neck, a thin light line can show where the head and body meshes meet.
