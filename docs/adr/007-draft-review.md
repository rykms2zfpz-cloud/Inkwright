# ADR 007: local-writer drafts are staged and reviewed beat by beat

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 0.4 rule 1: nothing AI-made is written without a staging diff the author can reject. M4 step 4 adds the
review between the director pipeline (ADR 006) and the chapter files.

## Decision
- `electron/core/staging.cjs` keeps each draft in `.margin/inkwright/staging/<date>-<id>.json` (Inkwright-only data,
  Part 0.3; Claude's file tools are denied `.margin/inkwright/**`). A crash or restart never loses a draft.
- Every beat starts `pending`; the author accepts or rejects each one (or all). `land` refuses while anything is
  pending or when nothing is accepted.
- `land` writes a **new chapter** (`nextChapterPath`) from the accepted beats, scenes separated by `* * *`; a scene
  with no accepted beat is left out. If any landed scene is `sexual`, the chapter is marked explicit **before** its
  text is written. History step: kind `claude` (the existing "AI" kind that Margin and Inkwright already show), summary
  `Drafted by the local writer (ai:local:<model>), accepted in review`. A new kind would show as unknown in Margin.
- A chapter-log entry is added from the scene cards' summaries (non-explicit, from the director), so the next
  director call knows what happened. The full continuity pass (ledger, roadmap, flags) for this path comes with M7.
- Landed and discarded drafts stay on disk with their status; nothing is deleted. Pruning old drafts is later work.
- UI: "Draft with the local writer" in the Write next panel starts a `draft` job; open drafts are listed there and open
  in a review dialog (`src/components/DraftReview.jsx`).

## Consequences
- The old "Write chapter" (Claude writes) path is unchanged; the mode setting from Part 2.1 can later pick between them.
- Editing a beat inside the review is not possible yet; the author edits after it lands (History keeps both versions).
