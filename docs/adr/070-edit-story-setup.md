# ADR 070: Editing the story setup after planning has started

- Date: 2026-12-22
- Status: accepted (step 3.4 of `docs/PLAN-OPEN-NOTES.md`; the author's answers D4 and D8 of 22 Dec 2026)

## Context
Story Setup (ADR 057) was offered once: for a novel without chapters, before planning. Changing the genre or the size later meant
editing single fields, while the Blueprint kept telling the planner the old choice. The author wants to edit it, also for novels that
exist, with a diff they approve.

## Decision
1. **The edit is a draft of its own**, `.margin/inkwright/blueprint-draft.json`. Until it is applied, the Blueprint in use, the
   prompts and the plan are untouched, also if the window is closed halfway.
2. **The diff is between seeds.** `blueprint.seeds` of the old and of the new Blueprint, held against `setup.json`. A field the setup
   did not change is never listed. A tick is suggested only where the plan is empty or still says what the old setup filled in.
3. **Only ticked lines change the plan** (`blueprintEdit.apply`), and go to the planner as [EDITED] with its next message, like any edit
   by the author. The documents are written the usual way, which keeps the author's own edits (ADR 043).
4. **Novels with chapters:** the setup can be chosen before "Read my novel and start planning". It is sent along with the documents and
   chapters, and the planner is told that those win. The novel's own documents stay untouched until planning finishes, as before.
5. **Not while the planning session is thinking**: its answer would overwrite `setup.json`.

## Consequences
- An edit of an adopted novel's finished plan reached only the hidden preview, not the documents; that is fixed for every plan edit.
- Tests in the real app no longer find the Claude of the PC they run on. A test for point 4 could have started it.
- The invented LitRPG `test/fixtures/litrpg-blueprint.json` is the test Blueprint (D8).
