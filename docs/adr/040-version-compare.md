# ADR 040: Compare two chapter versions side by side

- Date: 2026-12-14
- Status: accepted

## Context
Story memory part 2 (NEXT-SESSION post-1.0 list: "a side-by-side diff between chapter versions"). History could only
show one version as plain text, so the author had to guess what a Claude revision, a restore or an outside edit
changed. The agent review (ADR 033) already has a paragraph-then-word diff in `src/diff.js`.

## Decision
- `src/diff.js` gets `sideBySide(before, after)`: one row per non-empty paragraph, built on `diffBlocks`. A changed
  paragraph keeps its unchanged and removed words on the left and its unchanged and added words on the right, so each
  column reads as its own version. `foldRows` folds runs of unchanged rows, keeping one row of context per change.
- History's version window gets three buttons: *Just this version* (the old plain view), *Compare with the version
  before* (the next older step in the list) and *Compare with the text now* (`novel.read`). Older on the left.
- Renderer only: no new IPC, nothing stored. Help (Write), the side-panel tour step and What's new mention it.

## Consequences
- Long chapters stay fast: the paragraph LCS falls back to "all removed / all added" past 4 million cells, as before.
- The three-way merge for files changed outside Inkwright (ADR 041) reuses these rows.
