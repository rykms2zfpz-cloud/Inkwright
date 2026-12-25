# ADR 155: A novel opens with "Today"

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 4)

## Context
Drafts wait in Write, contradictions in the Roadmap, the release buffer in Publish, and the result of the overnight run in a folded box. After a day away, the author had to look at each page to know what to do.

## Decision
- A page "Today" stands first in the menu. A novel that has chapters opens with it; an author who wants the chapter at once chooses "Write" in Settings.
- `electron/core/today.cjs` only reads what the other pages keep. It never calls a model, so the page is there at once and costs nothing.
- It suggests exactly **one** next step. The order: a draft (it blocks the ones after it), an empty release buffer, a chapter due today, changes the continuity check wants confirmed, a contradiction, an outline that is used up, else the chapter the author was writing.
- Every line is a button to the place it talks about. A line with nothing to say does not appear.
- No points, no streaks, no counting of missed days. The word count of the day stays in the status bar.

## Consequences
- The release line appears only after the author used the release plan once.
- Tests that need Write from the start set `startPage: 'write'`.
