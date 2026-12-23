# ADR 101: Animal heads instead of a snout

- Date: 2026-12-23
- Status: accepted (step 5.6 of `docs/PLAN-OPEN-NOTES.md`)

## Problem
A muzzle was an egg shape on a human face. Lizardfolk, kobolds and minotaurs did not look like animals.

## Decision
1. **A muzzle is a whole head.** `make_heads.py` (Blender) melts simple shapes into one skin, presses in mouth, nostrils and eyes, and lays fur on in locks. Three heads:
   reptile, bull and wolf.
2. **Which one** follows from the other parts: bull horns → bull; scales, a lizard's or dragon's tail or dragon horns → reptile; else wolf.
3. **The human head is hidden** from the neck up by the skin material (as in ADR 061's body cut); eyes, teeth, brows and hair go too. The character is not changed.
4. The heads are made around the forehead bone, where horns and animal ears are placed, so those sit right. Parts made for a human face (fangs, whiskers, slit
   pupils …) are left out and listed as covered. Scales and other skin layers are drawn on the reptile's skin, not on its eyes.
5. A model the author registered for `muzzle` still wins (ADR 061).

## Rejected
- Sculpting the MetaHuman face: it stays within human limits.
- An AI model that makes heads from pictures: licences and quality differ, and the result needs work by hand. The author can still register one.

## Known limits
- The heads do not speak or blink; they turn with the head.
- The eyes are amber; the eye colour of the sheet is not used yet.
- Bark, crystal and other layers besides scales are not drawn on the animal head.
