# ADR 100: Studio makes its part models itself

- Date: 2026-12-23
- Status: accepted (needed by step 5.6 of `docs/PLAN-OPEN-NOTES.md`; closes a limit of ADR 097)

## Problem
Horns, tails, wings and lower bodies are built by a Blender script that had to be run by hand. After an update that made better models, an author would have kept the old ones.

## Decision
1. `make_parts.py` lives with Studio's other files, so Inkwright brings it along (ADR 097).
2. When a character is put on the stage, `part_models.py` starts Blender once for the parts it needs that are missing or were made by another version of the
   script. `Parts/made.json` keeps which version made each model. Models of the author's own (ADR 061) are not touched.
3. A model that Inkwright did not make, or that was changed since, is first copied to `Parts/old`.
4. Without Blender the models that are there are used, and the author reads what is missing and why.

## Known limits
- The first time a character needs new parts, Show in Studio takes a few seconds longer.
- Blender is found in its usual folder, or where the `INKWRIGHT_BLENDER` setting of Windows points.
