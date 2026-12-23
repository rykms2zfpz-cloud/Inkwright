# ADR 116: Plot lines as rows

- Date: 2026-12-23
- Status: accepted (from the comparison with other software the author asked for, point C5)

## Problem
Plottr's grid shows at a glance which thread was dropped. Our roadmap knows the same things, but as a graph (hard to read after 50 chapters) and as one warning after 30 chapters.

## Decision
1. **A third view on the Roadmap page**, next to Graph and Timeline: chapters across, setups down. A second switch shows people, places and things.
2. **Nothing new is stored.** Marks are worked out (`electron/core/plotlines.cjs`) from accepted roadmap links, the number of times someone is named, and the story outline for chapters still to write.
3. **Planning ahead writes one line into the outline**, "Come back to “…”", under what must happen in that chapter. Writers read it the way they already read the outline. Only that exact line is ever taken out again.
4. **Quiet** means ten chapters without a mark. It is shown, not reported: the warning on the right stays at the author's own limit.
5. Marks are placed freely instead of one box per chapter and row, so that a serial of 1,000 chapters stays quick.

## Consequences
- A setup without connected events has no marks; the row says "Not tied to a chapter yet".
- Renaming a setup leaves an old "Come back to" line in the outline as ordinary text.
