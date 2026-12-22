# ADR 075: A novel's skills: ready-made ones by reference, the author's own in a file

- Date: 2026-12-22
- Status: accepted (Builders M14 items 10–11, step 4.4 of `docs/PLAN-OPEN-NOTES.md`)

## Context
The template library has over 400 skills in 12 systems. A character sheet already has room for skills (`skills[]` with a status and a
chapter range, ADR 055), but nothing filled it. The author approved the `powers/` folder on 22 Dec.

## Decision
1. **Ready-made skills are not copied into the novel.** They follow from the templates its power system was started from.
   `powers/skills.json` holds only the author's own skills and the ready-made ones they changed; removing a change brings the original back.
2. **An id never changes its meaning.** Two systems share one skill id; the second one in the library, not in the novel, carries its
   system's name in front. So combining other templates later does not turn a character's skill into a different one.
3. **A rank the ladder lacks is said, not hidden or guessed.** Combined systems keep one ladder (ADR 074), so skills of the other
   system have no rank there. The author can give them one by changing the skill.
4. **Who has it stands on the sheet**, saved with the sheet. The range means the first and last chapter in which the character has the
   skill. A skill someone has can't be deleted.
5. **Suggestions: the app decides what is possible, the AI only chooses.** `skillAdvice.cjs` filters by rank, stats, traits, affinities and
   the skills needed first; at most 70 go to the AI, which returns up to 8 with why, when and risk. Any other id is dropped. An unset rank
   stops the question; unset affinities don't restrict. If the author's free text (role, arcs, rules) is sexual, it is left out of the question.
6. **Clash warnings** (rank, missing or later prerequisite, opposed affinities) come from the data while the author edits. Whether a skill
   strains a handicap or a power-system rule is a judgement, so that is the "risk" on a suggestion, not a warning.
7. **"Used too early"** is one more check without AI in `continuity.cjs`, and a warning, never an error: the skill's exact name in a paragraph
   with its owner (the main character need not be named), outside its chapters. Sentences about wanting, learning, remembering or lacking it
   are left alone, and so is a one-word name at the start of a sentence. It misses some uses rather than crying wolf.
