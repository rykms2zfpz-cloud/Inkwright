# ADR 120: A poster of a character

- Date: 2026-12-23
- Status: accepted (step 6.3 of `docs/PLAN-OPEN-NOTES.md`, M18 item 28, its last part)

## Problem
LitRPG readers love character pages. Authors build them by hand in a picture program, and every new level means doing it again.

## Decision
1. **The app sets the words, no model draws them**: name, facts, rank, stats, traits, handicaps and skills from the sheet, in HTML that the hidden cover window turns into a picture
   (1600 × 2400). A picture of the character is optional.
2. **Nothing readers don't know**: stats and skills are worked out for the chapter the author picks. The rest has no chapters on the sheet, so the window says so and every part has a tick.
   Age, rank and handicaps start unticked.
3. **Three looks** (night, parchment, system window) with the cover's fonts. Text gets smaller until it fits; long lists are cut with "… and 3 more".
4. **Under 18, or without an age: no picture.** The app checks it, not only the window.
5. Saved to `Art/Posters`. With a painted picture the note names its model, so it counts as an AI picture for KDP.

## Not done
PDF and other sizes: the picture is what Patreon, Royal Road and Discord take.
