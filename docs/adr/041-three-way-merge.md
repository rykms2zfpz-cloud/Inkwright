# ADR 041: Three-way merge for chapters changed outside Inkwright

- Date: 2026-12-14
- Status: accepted

## Context
Story memory part 3 (NEXT-SESSION post-1.0 list). Since ADR 019 a save on top of an outside change (Margin, sync, the
Claude agent) never overwrites it: the author's text goes to History as "Conflict" and the editor shows the other
version. The author then had to copy their edits back by hand, even when the two changes touched different paragraphs.

## Decision
- `electron/core/merge3.cjs`: a diff3 on **paragraphs** (text between blank lines). Lines were tried first; blank lines
  made the matching ambiguous, and a paragraph is what the author decides about. Where a changed stretch has the same
  number of paragraphs on all sides it is decided paragraph by paragraph, so neighbouring edits don't clash.
- `Novel.write` with a stale `baseHash` still records both texts in History, then calls `merge3.onConflict` with the
  loaded text (found in History by its hash). No conflict: the merged text is saved as a `merge` step and the error is
  `FS_MERGED` (the editor reloads and says so). Conflicts: the file is left as it is, the pending merge is stored in
  `.margin/inkwright/merges.json` as History step ids (no text copies), and `FS_CONFLICT` points to History › Merge.
  Without the loaded text in History the old handling applies unchanged.
- History shows **Merge waiting** and a Merge window: per conflicting paragraph *Yours*, *Changed outside* or *Keep
  both*; or *Keep the text as it is now*. A merge goes stale (and is dropped) when the file changes again.
- API: `merge.pending`, `merge.apply`, `merge.dismiss`.

## Consequences
- Nothing is ever lost: every input of a merge stays in History.
- Moved paragraphs show as delete + add, which can conflict; acceptable for prose, and the author sees both.
