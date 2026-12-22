# ADR 039: Story memory: arc and book summaries for the director

- Date: 2026-12-14
- Status: accepted

## Context
HANDOFF Part 3 item 11 asks for hierarchical summaries (scene → chapter → arc → book), regenerated only when dirty,
as idle background jobs on the Ollama helper. Until now the director got the chapter log: one sentence per chapter for
everything but the last five. For a 300-chapter serial that is about 300 lines in every planning prompt, and the
outline (ADR 038) and later the cover concepts (HANDOFF 5.x) need a short "story so far" too. The author chose story
memory as the next post-1.0 work on 2026-12-14.

## Decision
- `electron/core/memory.cjs`, stored in `.margin/inkwright/memory.json` (Inkwright-only data).
- Levels: the chapter summary already exists (summary.cjs, 3–6 sentences, written locally after a draft lands). On top
  of it one summary per **closed** arc (≤600 words) and one for the book (≤1200 words). Scene summaries are not kept:
  scenes are not stored apart from chapters, and the chapter summary is short enough.
- Arcs come from the plan's arc spans ("Chapters 1–25", the same parsing as `pipeline.arcFor`); without spans every ten
  chapters count as one arc. An arc is closed once the log has a chapter after it. The open arc is never summarized;
  the director keeps seeing its chapters one by one.
- Inputs are the chapter log **as Claude may see it** (`summary.forClaude`), so an explicit chapter reaches the helper
  only through its local summary. Outputs drop sentences with sexual words (same list as summary.cjs), are cut to the
  word limit, and a summary that matches the explicit-chapter firewall is stored as a neutral "withheld" line.
- Dirty check: each summary stores the SHA-256 of its input; `refresh` redoes only arcs whose input changed, then the
  book if its input (arc summaries + the open arc's chapter lines) changed. The helper must be local (same check as the
  chapter summary). A failing helper saves nothing.
- When: right after the chapter summary in the same background job (after a draft lands), plus a manual "Update the
  summaries" in Roadmap › *Story so far…*. A failure there only logs; the chapter summary stays.
- Use: `pipeline.referenceBlocks` builds the "Chapter log" block with `memory.logText`: the book summary, one line per
  closed arc with an up-to-date summary, then `compressLog` of the chapters not covered (always the last five). With
  no memory, or a stale arc, it is exactly the old chapter log for those chapters.

## Consequences
- Planning prompts for long serials shrink from one line per chapter to one paragraph per arc.
- **The outline reads it** (step 3.1, 22 Dec 2026): the story, the arcs, the chapters and the outline chat listed only the last 40 written
  chapters (the chat none). `memory.older` now adds the chapters before them: a paragraph per arc whose summary is up to date, else one line
  per chapter. It is the first part to go when a local model's context is short. Books of up to 40 chapters are unchanged.
- Cover concepts: Inkwright has none yet (the author describes the picture). When they are built (HANDOFF Part 6), they start from this.
- The helper writes up to ~1,100 tokens for an arc; on a 12 GB card that is well under a minute per arc.
