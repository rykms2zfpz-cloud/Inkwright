# ADR 072: Filling a character sheet from a description

- Date: 2026-12-22
- Status: accepted (Builders M13 item 6, step 4.1 of `docs/PLAN-OPEN-NOTES.md`)

## Context
A sheet has some thirty fields and long lists of traits and parts. Authors know their characters as a few sentences.

## Decision
1. **The AI sorts, it does not invent.** `electron/builders/describe.cjs` sends the author's text and the ids of races, overlays,
   parts and traits (about 5,000 characters), never the library or a chapter. Claude or a model on the PC, as the author picks.
2. **The answer is checked field by field.** Numbers are clamped, shares add up to 1, ids must exist. What does not fit is left out and
   named; one bad field does not cost the others. An answer with nothing usable is a plain sentence.
3. **The author takes or leaves each line.** Nothing is written: taken lines go into the sheet being edited, and Save writes it.
   Lists only grow. A chimera's races are not proposed, because they carry its body parts.
4. **Safety.** The call has its own guard purpose (`cast-from-description`), so text of an explicit chapter is stopped as everywhere.
   Explicit wording is not sent to Claude, a cloud model or another PC. With signs of someone under 18 it is refused for both, before the call and after.

## Addition, 2026-12-22: every field must be answered
Tried with a real local model (qwen3:14b) and an invented character: with optional fields in the answer format it gave only the race and left
out age, height, eyes, hair and look. Now every field is required and may be null. Three tries out of three found all of them.
