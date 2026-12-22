# ADR 068: The author compares settings blind

- Date: 2026-12-22
- Status: accepted (step 2.1 of `docs/PLAN-OPEN-NOTES.md`)

## Context
Three questions are open: Fresh or Classic word choice (ADR 044), scene notes for ideas, and rarity weights when passages
are searched (both ADR 063). The local judges turned out unreliable: one took the second answer shown in 92 of 96 cases.

## Decision
- **The bake-off, extended** (ADR 012): the same files, votes and reading screen. `electron/core/compare.cjs` makes pairs
  that differ in one setting, `electron/ai/compareDeps.cjs` calls the real writer, brainstorm and passage search.
- **Fair pairs**: same scene or question, same model, same prompt. KoboldCpp and local ideas also get the same seed; Claude has none.
  Sides are random. Each pair has its own scene: 20 invented scenes (12 golden cards and 8 more) and 20 invented questions
  (`resources/comparison.json`). Never the author's own text.
- **Blind until the end**: no setting names, no streamed text in the task panel, and no score of an unfinished comparison.
- **Honest result**: a two-sided sign test on the decided pairs. Under 10 decided pairs: "too few". Below 5 %: "ahead". Below
  20 %: "a little ahead, can be luck". Otherwise: "no difference shown". Ties, equal texts and left-out scenes are
  counted and shown. Rounds of the same question and model add up.
- **Rarity weights** live in `pick.cjs` behind `rare`, which only the comparison sets. Drafts are unchanged.
- **Privacy**: everything stays in the app's profile. Passages from the author's books are wiped after the last vote; results hold counts only.
  Ideas go to Claude only when the author ticks it, and then with notes only, which ADR 063 allows.

## Consequences
- Adding up rounds and looking after each one makes "ahead by luck" a little more likely than 5 %. Decide on the number of
  pairs first; a close result deserves one fresh round.
- The result holds for the author's taste, the invented scenes and the tested model.
- A comparison says nothing about whole chapters.
