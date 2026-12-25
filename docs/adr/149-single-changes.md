# ADR 149: Take or leave the single changes of the AI

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point T2); extends ADR 033 and 040

## Context
A rewritten passage could only be used whole, and the agent's work only file by file. One bad sentence meant losing the good ones, or repairing by hand.

## Decision
1. **A change is a changed sentence**, or a few next to each other (`changesOf` in `src/diff.js`). Words would be too small: half a rewritten sentence is seldom a sentence.
2. **Everything is taken until the author leaves something out**, as before. A click switches a change; J, K, A and R work as in the draft review.
3. **The button says what it does**: "Use 1 of 2 changes". With none taken it is off. "Accept all" in the agent's review leaves out what the author left out.
4. **The text is put together in the window and checked where it is written.** The agent's file goes through the same gates as before: unchanged since the run, the age
   check on the text that is really written, a history step, and the record of who wrote what.
5. **No package.** TipTap sells this; the comparison Inkwright already had does it. It now also handles long files: it divides them at lines that stand once in both.
6. **The selected passage goes to the AI as Markdown**, not as bare words. Otherwise the kept sentences would lose their italics.

## Consequences
- Left-out choices are not saved. Closing the panel or the app forgets them; the review itself stays.
- "Revise this chapter" still writes a whole new version, with History to go back. *(Changed on 25 December: ADR 168.)*
