# ADR 076: Export to Story Bible writes blocks under the numbered headings, and the author's lines win

- Date: 2026-12-22
- Status: accepted (Builders M14b item 11a, step 4.5 of `docs/PLAN-OPEN-NOTES.md`; D9 answered by the author on 22 Dec)

## Context
Characters, the power system and skills live in Inkwright's own files. The Story Bible, which the author reads and the AI writes from,
knew nothing of them. `docs/STORY-BIBLE-EXPORT.md` planned headings (`## Premise`, `## Power system` …) that differ from today's
template (`## 1. Series core` … `## 16. Decisions log`), which Margin checks.

## Decision
1. **The numbered headings stay** (the author, 22 Dec). The builders write `###` blocks inside them: power system, races and skills in
   section 2, one block per character in section 3. A Story Bible without numbers keeps its own headings.
2. **A block is the unit of a merge.** Its last export is kept in `.margin/inkwright/builder-base/story-bible.json` and merged line by line
   (`merge3`, ADR 043). Where both sides changed the same place, lines are paired by their label ("Age"), so a line the author added is
   never lost with it. A block the plan or the author wrote before the first export is filled up, not doubled.
3. **Review first.** Every changed line has its own tick. A line that would replace the author's starts unticked, and so does removing a
   block or bringing back one the author took out. The review is tied to the file and the data; if either changed, it is made again.
4. **History.** The export is a step of the kind `builders`, so it does not count as words written today. When a line of the builders was
   refused, their full version is a step too.
5. **Left out, and said in the window:** lines with sexual wording, because Claude reads the Story Bible (the check is the one of ADR 072),
   and drafts the author has not saved yet. Psychology is not exported: "Seed the Story Bible" already does that (ADR 059).
6. **Exporting tells the AI.** ADR 074 kept the power system out of prompts. Text in the Story Bible does reach them, so the window says
   so, and it only happens when the author exports. In the "author's own changes" block (ADR 045), which has a size limit, exported lines
   come after the author's edits.
7. **The plan and the export share the file.** A new file is also stored as the plan's base, so planning later merges into it. When the
   plan of an adopted novel replaces the file, the blocks count as new again.

## Consequences
- Cosmology, places, factions and the main character's path have no builder yet (M16, M17); each adds its blocks when it is built. The
  timeline waits for the path (M17), because the roadmap's events are partly found by the AI and not yet the author's word.
- "To fill" lines, the checklist and the brainstorm button are the second part (11b).
