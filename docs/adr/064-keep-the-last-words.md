# ADR 064: Keep the last words typed

- Date: 2026-12-22
- Status: accepted (author's answer D2 in `docs/PLAN-OPEN-NOTES.md`: the copy lives in Inkwright's own folder)

## Context
The page saves 1.2 s after the last key. Tests showed that text typed inside that time was lost when the author closed
the window, quit, pressed "Restart and update", closed the novel, or when Inkwright crashed. Two more gaps: someone who
types without a pause is never saved by that timer, and after a failed save the text was no longer tried again.

## Decision
1. **Save before closing.** `src/flush.js` holds the savers of the open views. Closing the novel runs them first. Main
   holds the window's `close` (`savePageFirst` in `main.cjs`), asks the page to save, and closes when it answers or
   after 3 seconds. An update asks before the installer starts, because the installer closes Inkwright.
2. **A recovery copy between saves** (`electron/storage/recovery.cjs`): every 0.3 s while typing, the page's text, its
   path and the hash of the file it is based on go to `<userData>/recovery/`. A good save deletes it.
3. **Offered, never applied.** If a copy differs from the file when its page opens, a note shows it with *Show it*,
   *Put it back* and *Delete it*. It becomes a separate "offer" file, so typing on cannot replace it.
4. **Put it back** saves with the hash the copy was based on, so a file changed meanwhile goes through the usual
   conflict and merge flow (ADR 041).

## Consequences
- At most about 0.3 s of typing can be lost in a crash.
- The copies are plain text of the manuscript in the app's folder on this PC. They are never synced, sent or logged.
  Copies of a novel that is never opened again stay there.
- Other forms (Planner, Cast) are not covered; they have their own save buttons.
