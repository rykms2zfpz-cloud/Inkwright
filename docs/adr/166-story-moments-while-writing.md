# ADR 166: Marking a story moment while writing

- Date: 2026-12-25
- Status: accepted (an open Phase 7 wish: "tagging story moments while writing")

## Context
Images offers every event of the roadmap as a picture. Events came from mapping a chapter with AI, or from the Roadmap page. While writing, the author had to leave the page to keep a good moment.

## Decision
1. **A second button under the note box in Write**, not a new panel: "Story moment" takes the sentence in the box.
2. **It is an event on the roadmap.** So the timeline, the lanes and Images know it, and nothing new is stored. Undo takes it back.
3. **The author's own words, no AI.** The sentence becomes the title, and the prompt of a picture. The text of the chapter is never used for a prompt (HANDOFF 5.4).
4. **Only people and places named in the sentence are wired to it.** The selected passage often speaks of people who are not there. The page says who was found.
5. **The selected passage is only the way back:** its first paragraph is kept as the anchor when it stands in the file.
6. **The gates stay where they are.** Images refuses explicit chapters and people without an adult age, as before.

## Consequences
- A sentence without names makes a picture without described people. The button's tip and the help say so.
