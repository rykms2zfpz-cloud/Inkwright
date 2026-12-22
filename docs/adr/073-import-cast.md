# ADR 073: Known characters become draft sheets

- Date: 2026-12-22
- Status: accepted (Builders M13 item 7, step 4.2 of `docs/PLAN-OPEN-NOTES.md`: "Drafts only; the author's codex text wins")

## Context
A novel in progress knows its characters in four places: the codex, the plan, a hand-written Story Bible and the roadmap. Typing them
again into sheets is work, and a sheet that is saved writes age and appearance into the codex, which goes into prompts.

## Decision
1. **`electron/builders/importCast.cjs`, without AI.** The four sources are joined by name and alias. For age and look the codex wins,
   then the plan, the Story Bible, the roadmap. Characters that have a sheet are not offered.
2. **Guesses are shown as guesses.** A race is read only from a word in the text, which is shown next to it; else it is Human and the
   list says that none was named. An age that is not a number goes into the notes. Nothing is read from a name.
3. **A draft is a sheet with `draft: true`** (the schema is loose, so the format is unchanged), stored without the codex bridge: a guess
   never reaches a prompt. Save in the Cast view removes the mark and settles it with the codex as always (ADR 055).
4. The plan's "Opposition by arc" is listed but not ticked, because it often names groups.
