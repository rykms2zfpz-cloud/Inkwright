# ADR 013: continuity engine v2 and private chapter summaries

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 4 P2 #9 (typed state ledger, diffs with evidence, deterministic validators) and P0 #1 (continuity uses
a non-explicit local summary; Claude never sees an explicit scene). The v1 ledger (`ledger.json`) only held numbers
per name, and every change landed without the author seeing it.

## Decision
- `electron/core/continuity.cjs`, stored in `.margin/inkwright/continuity.json` (version 2; migrated from
  `ledger.json` on first load, which stays as Margin reads it): entities with ids, aliases, status (alive / dead /
  absent since a chapter) and fields; per-chapter snapshots; days; diffs
  `{entityId, field, from, to, evidenceQuote, chapter}` with status pending / approved / rejected.
- `afterChapter` runs after every chapter (Write next chapter and a landed director draft): reported changes become
  pending diffs; `decideAndSync` applies an approved diff and also corrects the v1 ledger.
- Validators, no AI: stat arithmetic and rule bounds, status window vs ledger, near-miss canonical names
  (edit distance), day order (off for flashbacks), dead or absent characters acting (verbs of action next to the
  name, skipped in memory/dream sentences). A fixture chapter with errors and a clean twin that must raise nothing.
- Private summaries (`electron/core/summary.cjs`): the local helper (Ollama on this PC only; remote hosts and cloud
  tags refused) writes 3–6 sentences of plot events and character changes with no sexual detail. Sentences with
  sexual terms (English + German) are dropped; a summary sharing an 8-word fingerprint with an explicit chapter is
  withheld. Stored in the chapter log with `summarySource: 'local'` (`'card'` until then, `'withheld'` if dropped).
  It runs as a background job after a draft lands, and on demand (`chapter.summarize`).
- The director's context passes the chapter log through `summary.forClaude`: an explicit chapter appears only with
  its local summary, otherwise with a neutral line; if the explicit-chapter list is damaged, every chapter is
  treated as explicit (fail closed).

## Consequences
- The checks are cheap and predictable but word-based: they will miss paraphrased errors and need tuning on real
  chapters. False alarms are shown, never auto-fixed.
- A summary needs the local helper; without Ollama the old summary (or the neutral line for explicit chapters) stays.
