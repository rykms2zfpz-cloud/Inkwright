# ADR 099: Lower bodies and goat legs fit the character

- Date: 2026-12-23
- Status: accepted (step 5.6 of `docs/PLAN-OPEN-NOTES.md`)

## Problem
The ring that covers the cut at the hips was made for one average body, so wide hips stuck out. The goat legs began above the knee with a wide rim and looked like
boots. And the cut left out everything below hip height, also the fingertips, which hang lower.

## Decision
1. **Studio measures the body** (`body_fit.py`): the points of the body mesh at rest in a slice give its middle and the smallest ring that goes round it. This takes
   under 0.1 s. Lower bodies are placed and scaled by it in width and depth; their height still follows the character's height.
2. The ring is squarer than an ellipse, as hips are. The models are made for hips of 41 × 27 cm, so most characters need little scaling.
3. **Goat legs start in the middle of the thigh**, as wide as it is, with the knee forward, the hock back and locks of fur that hide the seam. The base clothing stays.
4. **The hands are never cut:** the cut stops between the hips and the hands.

## Known limits
- The models must be made again with `make_parts.py`; with old ones the ring stays too narrow.
- A registered horse body of the author's own is placed as before.
- The legs do not bend with the knees yet.
