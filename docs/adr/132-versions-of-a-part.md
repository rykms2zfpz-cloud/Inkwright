# ADR 132: Another version of one part of a draft

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S2); extends ADR 007

## Context
A part of a draft could only be accepted or rejected. A weak part in a good chapter meant a gap to bridge by hand, or drafting the whole chapter again.
NovelAI and SillyTavern let writers generate again without losing the first text, and switch between the results.

## Decision
1. **The same path as the first time.** `director.redoBeat` starts `draftChapter` from a checkpoint in front of the part: the draft's own scene plan, the
   text before it as the author has it now (picked versions, without rejected parts), and every gate. For an explicit scene the full check afterwards
   also reads the parts that follow. A blocked version is never kept.
2. **The plan and the note are saved with the draft.** Drafts from before this version have none; the button is off and says why.
3. **All versions stay** (`versions`, `pick`), at most 12 per part. The part's own `text`, `words` and `model` always hold the picked one, so landing,
   the overnight run and the voice check read drafts as before.
4. **A decision is about a text.** A new or another version makes the part undecided again.
5. **The parts after it are not written again.** The writer is told what comes next, but not its wording.
6. **Keys:** J and K move, A and R decide and go on, N writes another version, ← and → switch.

## Consequences
- No tree of whole-chapter branches: versions per part answer the need, and a tree is hard to read.
- A chapter of an overnight run follows the open drafts before it, as when it was written.
- Switching versions in an explicit scene can make a combination that no check read as a whole; the check before export still reads the chapter.
