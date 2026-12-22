# ADR 069: Fade to black as a setting

- Date: 2026-12-22
- Status: accepted (step 3.3 of `docs/PLAN-OPEN-NOTES.md`; the default is the author's answer #5 in HANDOFF Part 14)

## Context
HANDOFF 2.2 asked for a setting for mature scenes. Only the author's default existed: sexual scenes are written out, by the
local model.

## Decision
1. **`matureScenes`**: `explicit` (default) or `fade`. In Settings › AI, **Sexual scenes**. For the local writer; Claude never writes
   explicit scenes.
2. **Fading changes only what is asked for.** The planner plans the lead-up, the cut and what follows; the writer is told to end the
   scene there; no explicit example passages are used.
3. **The scene stays `sexual`.** So nothing about the gates changes: only a model on this PC writes it, the minor gate checks the
   writer's whole output before anything is cut, the text is fenced off from Claude, and the chapter is marked explicit. The author can
   take the mark off.
4. **A writer that goes on anyway is cut** at the first paragraph with clearly sexual wording (`minorGate.isSexual`). The word list is
   short on purpose, so a veiled description can get through; the help page says so.

## Not built
"Off" (no such scenes at all) from HANDOFF 2.2: the plan asks for fade to black only, and a note for the chapter or the plan does it.
