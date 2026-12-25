# ADR 163: Only point out, never rewrite

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 5; T9 and T12)

## Context
Some authors want hints, but no AI in their sentences. On Royal Road, a chapter an AI edited can need a tag. Not pressing the buttons is not enough: the author wants to be sure.

## Decision
1. A switch in Settings › Editor (`pointOut`, off by default). When it is on, no AI changes the text of a chapter that exists.
2. **The main process refuses**, not only the buttons: rewriting a passage and revising a chapter end with a message. Changes the Claude agent made to existing chapters are left out of its review, and the log says so. A run from before the switch was turned on can only be rejected for chapters, and a chapter it renamed is not offered as a new one. The Notes desk never changes a chapter, whatever the switch says: such a card becomes a note on the passage.
3. New chapters an AI writes are not affected. The author asks for those, and the disclosure counts them.
4. "Fix" under a style hint stays. It is a fixed rule, not an AI.
5. In Write › Style, repeated words and heavy sentences stand open at the top. The other groups are folded.
6. Publish says that Royal Road is said to run a detector. The source is a report, and the text says so.

## Consequences
- The switch counts for the whole app, not for one novel.
