# ADR 104: Face shapes from the sheet

- Date: 2026-12-23
- Status: accepted (step 5.6 of `docs/PLAN-OPEN-NOTES.md`)

## Problem
Every character in Studio had MetaHuman's average face.

## Decision
1. **17 features from -1 to 1** (jaw, chin, nose, lips, mouth, cheeks, eyes, brow, forehead, width), worked out in `electron/studio/face.cjs`: the sheet's words
   win over the race template's face words, those over the usual for the sex. A small difference from the character's id keeps two characters apart, and is the
   same every time.
2. **Studio moves MetaHuman's face points** (`face_shape.py`). The model gives way only a little per move, so Studio pushes up to 12 times until the points are in
   place (under a second). It always starts from the average face, so the same sheet gives the same face.
3. **A face shaped by hand is never touched.** Studio stores a checksum of the shape it left on the character asset. If the face is neither the average nor that
   shape, it stays, and Inkwright says so.

## Rejected
- Setting the face model's 1,397 numbers directly: their meaning is not documented and may change with MetaHuman.

## Known limits
- The words are English, and only the ones in the list.
- To give a hand-shaped face back to Inkwright, the character asset has to be deleted in Unreal.
- A new face makes Unreal prepare its hair again, which can take some minutes.
- Asymmetry, scars and age are not shaped.
