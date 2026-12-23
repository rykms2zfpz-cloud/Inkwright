# ADR 102: Flames, aura and extra arms move

- Date: 2026-12-23
- Status: accepted (step 5.6 of `docs/PLAN-OPEN-NOTES.md`)

## Problem
Flame hair and the elemental aura stood still, because Unreal's particle systems (Niagara) can't be built from Python. The extra arms were a stiff model.

## Decision
1. **The material moves them.** Flame tongues bend and stretch, most at the tips, and their light flickers. Slow bright patches wander over the aura. It is all
   worked out from place and time, so there is nothing to import and it costs little.
2. **The extra arms have bones** and a four-second loop like tails and wings, each side on its own beat.

## Rejected
- A Niagara system made by hand and shipped as a file: Unreal files of our own would have to match the author's Unreal version.

## Known limits
- No sparks or smoke.
- The extra arms do not take part in poses.
- As with tails and wings, the arms move only while Studio's view is in real time (the default).
