# ADR 137: The order of telling and the order of happening

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S7; Aeon Timeline and Plottr were the examples)

## Context
The roadmap knew one order: the chapters. A flashback in chapter 40 counted as happening after chapter 39. So the checks warned about a dead character
who appears in a memory, and the writer was told that someone is alive because a flashback said so last.

## Decision
1. **An event happens when it is told, until the author says otherwise.** Only the exceptions are entered: before, after or at the same time as another
   event, or before the book begins. No dates: most stories have none, and a relation stays right when chapters are added or moved.
2. **A moved event hangs on its event** and goes with it. Circles are refused when they are entered; what can't be followed counts as told.
3. **Timeline › As it happens** lists all events in that order, with the chapter that tells them. Backstory without a chapter gets a place too.
4. **The roadmap checks and the writer use it.** "Dead since…" and "but it happens later" go by the order of happening. The packet for the writer marks
   a flashback, and the status of a character is the last one in story time. "Paid off before it is set up" stays with the telling: that is about readers.
5. **Its own file**, `.margin/inkwright/story-order.json`. `roadmap.json` is shared with Margin and keeps its shape.

## Consequences
- Nothing changes for a novel without entries.
- The "flashback" tick in the continuity box is about the text of one chapter and stays as it is.
