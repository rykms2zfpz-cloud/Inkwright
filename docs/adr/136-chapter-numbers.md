# ADR 136: Chapter by chapter, and "what if"

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S6; builds on ADR 114)

## Context
The stat history shows one character in a table. To check a chapter, the author wants the opposite: one chapter, everyone, before and after. And before
changing a reward or a level, they want to see what it would do to the chapters after it.

## Decision
1. **A second view in the stat history window**: a slider over the tracked chapters, with before, after and change for everyone. Only numbers that
   changed, or every number. Skills that start or end in that chapter (from the cast sheets) stand below.
2. **"What if"**: a number changes by, or becomes, something in the chapter on the slider. The rows are worked out again with the imagined changes
   (`history(ledger, whatIf)`), and stand in a column of their own beside the real ones.
3. **Never saved.** The imagined changes live in the open window only. No call writes them, and closing the window forgets them.
4. **The story wins again**: when a later chapter sets a number outright, the imagined change ends there. Adding to a number the story has not said yet
   stays unknown; nothing is guessed.
5. With a level curve in the power system, a level and experience that no longer fit together are named, by the same rule as in the ledger check.

## Consequences
- An imagined change comes after what its own chapter says, so "becomes 500" in chapter 3 is the value at the end of chapter 3.
- To make a change real, the author still writes it in the chapter or uses "Fix a number".
