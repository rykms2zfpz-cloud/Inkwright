# ADR 142: Story graph: chapters folded into arcs, only the visible part drawn

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S12)

## Context
Measured with the 1M-word test novel (200 chapters), 40 names that every chapter mentions and 800 events: 1,040 points and 9,599 lines, all drawn anew
on every mouse move. One frame took 41 ms at the median, also when zoomed in. And 200 chapters on one heap say little.

## Decision
1. **An arc stands for its chapters.** Their lines to the same entry become one, with the mentions added up. The arcs are those of the story memory
   (`memory.spans`): the planned spans, else ten chapters each. An arc with a single chapter stays that chapter.
2. **Folded from more than 40 chapters on**, else open. "Fold chapters into arcs" switches it; a double click or "Show its chapters" opens one arc.
3. **Nothing gets lost while folded**: the list, the search and the links in the details still know every chapter; its arc is marked instead.
4. **Only what is on screen is drawn**, with a margin. The drawing is kept while the map moves less than a step.
5. The graph stays SVG. A canvas would be faster still, but needs its own hit testing and labels, and this is smooth enough.

## Consequences
- The same novel: 8 ms per frame folded, 12 ms zoomed in.
- Folding is only a view. It is not saved, and the notes for Obsidian don't change.
