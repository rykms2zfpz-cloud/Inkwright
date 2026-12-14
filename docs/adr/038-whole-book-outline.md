# ADR 038: Whole-book outline as chapter cards, by Claude or a local model

- Date: 2026-12-14
- Status: accepted

## Context
The author's list: a function to outline every chapter from 1 to the end with the important things that should
happen, without writing scenes, and a choice of who outlines (Claude or a local model). The roadmap already has
chapter cards (from planning) that "Write chapter" follows one per chapter, and since ADR 037 the local writer too.

## Decision
- `electron/core/outline.cjs`: from the next chapter to the planned last one (from *Total length* "~120 chapters",
  else the last arc's span end; the author can change it, at most 400), in batches of at most ten chapters that never
  cross an arc's span. Each batch gets the plan (planner digest, or brief/Story Bible), the written chapters' log
  (through `summary.forClaude`, so explicit chapters stay withheld from Claude), the outline so far (last 15 in full)
  and the arc. JSON per chapter: title, `happens` (2–5 items), `purpose`. A missing chapter is kept as a gap with a
  warning.
- Who: Claude, or any Ollama model (`llm.complete` with `via`/`model`, ADR 037), purpose `outline`.
- The result is a draft in `.margin/inkwright/outline.json`; the author can edit any chapter. "Use as my chapter plan"
  replaces the roadmap's `cards` with one card per chapter (`card-outline-<n>`, `origin: 'outline'`, the synopsis
  "Must happen: …; …. Why."), using only the existing card fields so Margin reads them as before. The replaced cards
  are kept in the outline file and can be brought back. `planner.syncRoadmap` no longer re-adds planning cards while
  outline cards exist.

## Consequences
- Written chapters use their card up as before, so the outline shrinks as the book grows; outlining again starts at
  the next chapter.
- Live check (2026-12-14, qwen3:14b on this PC, sample novel): 12 chapters in 160 s, no gaps.
