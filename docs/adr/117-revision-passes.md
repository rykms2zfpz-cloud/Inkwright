# ADR 117: Revision passes

- Date: 2026-12-23
- Status: accepted (from the comparison with other software the author asked for, point C6)

## Problem
The app checks a chapter for everything at once, while it is being written. A finished book is revised differently: one question, all chapters, then the next question. Nothing remembered how far that had come.

## Decision
1. **A page of its own, "Revise"**, between Notes desk and Images. Nine questions from big to small, and the author's own.
2. **No model.** What is pointed at comes from checks we have (style checks, canon check, plot lines) and a few counted here (`electron/core/revision.cjs`): how chapters start and end, talk without a speaker, unusual length, habitual phrases. So it is free, works offline, and explicit chapters need no special path.
3. **Findings are hints.** Nothing is changed by itself. "Leave it" uses the learning of the style checks.
4. **Ticks** are stored in `inkwright/revision.json` per question and chapter, with a hash of the text, so a chapter that changed later is shown as changed, not as done. They follow a renamed chapter.
5. **Habits** are counted in the 50 chapters on each side, not in the whole serial: that is what a reader remembers, and it stays quick.

## Consequences
- The word lists for openings and endings are English. Other languages still get the text to read and the "same first word" hint.
- An older version ignores the file; ticks stay.
