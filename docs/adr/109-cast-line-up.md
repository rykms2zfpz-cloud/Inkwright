# ADR 109: The cast side by side in Studio

- Date: 2026-12-23
- Status: accepted (step 5.7 of `docs/PLAN-OPEN-NOTES.md`, M15 item 16, its last part)

## Problem
Studio showed one character at a time, so nobody could see that the dwarf reaches the minotaur's belt.

## Decision
1. **Two to six saved characters**, left to right in the order they are ticked, at their true sizes, with their names above them. Six, because each stays open in Unreal.
2. **The same call as "Show in Studio"** (`apply_sheet` with `lineup`), one per character. One that fails is named and doesn't stop the others.
3. **Studio measures, the app doesn't guess** (`lineup.py`): each character is staged as always and then moved until it stands clear of the one before, wings and spider
   legs included. The camera moves back until everyone fits.
4. **Nobody is linked.** The Choices panel and the sliders belong to one character, so a line-up ends the link.
5. Layers and moods apply to everyone; the age rule of ADR 108 is checked for each character.

## Tests
`test/e2e/castStudio.e2e.mjs` clicks the Studio bar against a small web server that answers like Unreal. In tests the app never talks to the real Studio's port.
