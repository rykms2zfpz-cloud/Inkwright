# ADR 046: A top-down story outline, and forgetting deleted chapters

- Date: 2026-12-15
- Status: accepted (extends ADR 038)

## Context
The author (2026-12-15), with a screenshot of Write next showing "Chapter 1", "Next plan card: Chapter 3" and a
chapter log of 7:
1. "this makes no sense", and later "I have deleted all chapters, yet there are still things in the roadmap".
2. Add a step between Plan and Write where the AI works out what happens without writing beats: a summary of the
   whole story, of each arc and of each chapter, filled from big to small, optional. When it is used, the writer must
   look up what is supposed to happen, fit everything into the chapter, keep the previous and the next chapter in
   mind, and use it as a guideline against drift.

Found for 1: the chapter number counts chapter files; the chapter log, roadmap nodes, ledger, continuity and story
memory keep everything from chapters whose files were deleted; and plan cards are removed from the list as chapters
are written ("cardsDone"), so the next card left had nothing to do with the chapter number. Nothing compared them.

## Decision
- **Story outline** is its own view (nav: Plan, Story outline, Write). `outline.cjs` version 2 holds `story` (text,
  rev), `arcs` (name, from, to, summary, rev, basedOn), `chapters` (number, title, summary, happens, purpose, basedOn,
  edited/written) and `follow`. Version 1 files load as version 2 (`status: 'used'` → `follow`).
- Levels are made in order: `makeStory` → `makeArcs` (the plan's arcs keep their names and spans; `fitArcs` closes gaps
  and ends at the last chapter) → `generate` (all chapters, or one arc's, each batch seeing the story, its arc
  summary, the outline before it and the outlined chapters after it). Chapters already written come from the chapter
  log. Claude or any local model. The same canon rules as ADR 045: keep the plan, invent boldly where it is open.
- Every level is editable. A level made from an older revision of its parent is reported by `stale()` and marked
  "may be out of date" in the view, never overwritten. Hand edits count as the author's.
- With `follow` on, `guide(novel, N)` gives a writer the story, the arc, chapter N, the previous chapter (planned;
  the log says what really happened) and the next one. `nextInfo` (Claude) and the director (local writer, overnight)
  take chapter N from it by number instead of the next card. The brief tells the writer to make everything chapter N
  must contain happen, in a way that follows from where the story really is, and to set up the next chapter without
  doing it. The director's canon check also reports a must-happen point no scene card covers, and a card that does
  the next chapter's events. "Use as my chapter plan" (cards made from the outline) is gone. Old cards stay; the
  outline wins while it is on.
- **Mismatch notes** in Write next: a card titled "Chapter M" offered for chapter N, and log entries for chapters
  that are no longer in the book.
- **Forget the deleted chapters** (`forget.cjs`, in Write next and Roadmap; it asks first and lists what goes):
  - The chapter log entries whose file is gone are removed.
  - Roadmap entries made by the AI from those chapters are removed with their links and `mapped`. Entries the author
    or the planning session made are kept, only untied from the chapter.
  - The ledger's lines and items for those chapters are removed. With no chapter left, its numbers start again from
    the plan's starting values.
  - Continuity goes back to the snapshot after the last chapter left.
  - Arc and book summaries that cover those chapters are removed, and so are the outline's copies of them.
  - The planning session's cards for chapters after the last one left come back.
  - Every file keeps its old copy in the novel's backups.

## Consequences
- The outline is a guideline, not a script. Drift is limited because each chapter must make its planned points
  happen and sees its neighbours, while the scenes and prose stay free.
- Forgetting is explicit. Inkwright never cleans up by itself, because chapter files may only be moved for a while.

## Update (2026-12-15, 1.4.2): drift from the Story Bible and the arcs
The author found the chapter outlines contradicting the Story Bible and the arcs above them. Causes found:
- With a Planner setup, the outline got only the plan digest; the Story Bible (where the author keeps canon and edits
  after planning) never reached any level.
- Every batch listed the title of every earlier chapter (1,400 lines late in a 1,500-chapter book). With a local model
  (num_ctx 16384, 6,000 tokens kept for the answer), Ollama cut the start of the prompt: the plan and the story.
- The arc summary sat in the middle of the prompt, under that list, and nothing checked the result.

Decisions:
- Every level gets the Story Bible and Series Planning as canon that wins over everything else (`input.bible`).
- `fitPrompt` fits each prompt to a character budget (local: (num_ctx − 6,000 − 400) × 3; Claude: 400,000). Parts keep
  their order; the plan is shortened first, then earlier chapters (the most recent stay), then the Story Bible, then
  the story. The arc summary and the request are never shortened and come last.
- Earlier chapters: earlier arcs by name, this arc's chapters by title, the last 15 in full.
- After each batch, a check call (`CHECK_SCHEMA`) lists contradictions with the Story Bible, story and arc; the batch
  is outlined again once with them, checked again, and what is left is kept as `flags` on the chapter (shown in the
  view; editing the chapter clears them). A failed check never stops the outline, like the canon check of ADR 045.
  This costs one extra call per batch, two more when it finds something.

## Update (2026-12-24): a chapter from the middle
- Deleting with Inkwright's own button used to untie the roadmap's entries at once, so "Forget the deleted chapters" found nothing. They now keep the path of the deleted copy.
- When a forgotten chapter was not the last one, the later ones move up. What Inkwright keeps by number moves with them (`renumber.cjs`): the ledger, the continuity check, the roadmap's
  findings that were set aside, and the chapter log. The current values stay, because the later chapters build on them.
- Numbers the author set (cast, factions, the path, the codex, the story outline) move only after a second question.
- If the log no longer says which number belongs to which chapter, nothing in the middle is touched.
- Still never automatic: files that vanish outside Inkwright may only have been moved for a while.
