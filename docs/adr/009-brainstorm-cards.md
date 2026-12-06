# ADR 009: brainstorm with ~8 cards, merged without softening

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 2.2, 2.2c and Part 4 item 10: for a planning question, Claude and the local helper model each offer 4
ideas; the author picks one or more, Claude merges them into one Story Bible entry. Creativity first: the rules may
not shape the ideas. Acceptance scenarios 9 and 19.

## Decision
- `electron/core/brainstorm.cjs` is pure; the AI calls come in as deps (`claude`, `local`, `merger`), built by
  `electron/ai/brainstormDeps.cjs`. Claude goes through `llm.complete` (claudeGuard; the replay provider in the tour).
  The helper model (`helperModel`, else the writer model) is called through Ollama directly, so both sources work
  even when the main backend is Claude. In the tour no local model is ever called.
- Claude: verbalized sampling, `count + 1` candidates with probabilities, keep those below 0.10, show the `count`
  least likely. Helper: one call per persona slot (mythic, grimdark, mechanics-first, small and strange) on a
  temperature ladder (Bold 0.8 / 1.0 / 1.15 / 1.3, `min_p` 0.08), one after another (one model on the GPU).
  Wildness (Grounded / Bold / Wild) shifts the ladder.
- Card prompts get the question, the premise and the decisions so far, framed as inspiration ("you may break or twist
  any of it"); never the rule list. A separate call afterwards labels cards that break canon ("breaks: …"); a failed
  label call means no badges, never hidden cards.
- A failing or missing source is topped up by the other one, with a warning. Near-duplicates (≥ 60% word overlap)
  are dropped.
- Merge: "combine, do not soften", contradictions listed, not resolved. Every proper noun of the picked cards' pitches
  must be in the value or in `droppedDetails`: one retry, then the missing names are added to `droppedDetails`. Titles
  are not scanned (Title Case looks like names). `keptFrom` keeps only real card ids.
- "You decide" accepts card ids or the numbers shown.
- History: `.margin/inkwright/brainstorm/<topic>.json`, all rounds' cards, picks, stars, comment, merge, blind flag,
  `rejectedMemory` (cards passed over, fed to "8 more" as "do not repeat these premises"). Last 100 per topic.
- "Use this" writes the merged value into the field itself (after the planner turn, so Claude cannot reword it) and
  sends the planner an [ANSWER] that says so; topics without a field (lists) go through the planner as before.
- UI: the existing question card gets "Brainstorm 8 ideas" (Wildness, Blind); the quick 2–4 options stay for when the
  author does not brainstorm. Keys 1–8 pick and Enter merges, except while typing.

## Consequences
- The reconciliation step ("Check against my rules", Part 2.2c) and the conformance pass are a separate step.
- Blind statistics are counted from the decision files, locally.
