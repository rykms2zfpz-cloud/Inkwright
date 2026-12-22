# ADR 074: The novel's power system is one file, started from templates

- Date: 2026-12-22
- Status: accepted (Builders M14 items 8–9, step 4.3 of `docs/PLAN-OPEN-NOTES.md`; the author approved the new folder on 22 Dec)

## Context
The template library (ADR 049) has 12 power systems, but a novel had no place for its own. Skills, the "used too early" check and the
Story Bible export (4.4, 4.5) all need one.

## Decision
1. **`.margin/inkwright/powers/system.json`**, a new file in a new folder. No existing file changes, and nothing is written until the
   author starts a system. `electron/builders/powers.cjs` reads and writes it with the atomic store.
2. **A loose copy.** The template's fields, but unknown keys are kept and texts may be empty, because it is saved while the author
   types. A file that can't be read is reported and never replaced on its own.
3. **Combining joins lists by id.** The same affinity from two templates keeps the first one's words and joins opposites and
   combinations; anything else with the same id and other content is kept twice. **Ranks are not joined**: a character stands on one
   ladder, so the author picks whose it is. The order of picking decides what comes first.
4. **Starting over asks first** and leaves a dated copy in the novel's backups.
5. **Picture and check are computed in the page** (`src/powersCheck.js`), from the data only, without AI, so they follow the typing. The
   picture draws only lines the data has: the climb, opposites, combinations. The check separates likely mistakes from questions; an
   opposed pair that combines (yin and yang in the shipped template) is a question.
6. **It does not go into prompts yet.** Telling the writer about it changes drafts and prompt budgets, so that is a decision of its own.
   The view and the help page say so.
