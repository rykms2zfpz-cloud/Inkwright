# ADR 037: The author picks who writes and who plans the scenes; local drafts follow the chapter plan

- Date: 2026-12-14
- Status: accepted

## Context
The author's list: KoboldCpp "works only for writing overnight", the overnight run "works in a weird way", writing
should be "more fluid", and a local model should be able to direct the scenes as well as write them, swapped on the
GPU when they differ. In the code: "Write chapter" always went through `pipeline.writeChapter` (one AI for
everything, never KoboldCpp); only "Draft with the local writer" and the overnight run used the director path, where
the director was whatever the backend was. Neither director path read the roadmap's chapter cards, so local drafts
and overnight chapters ignored the plan, and a resumed night counted already-landed drafts twice.

## Decision
- Settings `writeWith` ('claude' | 'local' | '' = from the backend), `director` ('auto' | 'claude' | 'local') and
  `directorModel` ('' = the writer model, any Ollama model, or 'koboldcpp'). The Write panel shows them as "Who writes"
  and "Who plans the scenes"; "Write chapter" runs `pipeline.writeChapter` for Claude and `draft.start` for the local
  writer, and the finished draft opens its review.
- `llm.complete` takes `via` ('claude' | 'local') and `model`, so a call can go to Claude in local-only mode or to a
  different Ollama model. The firewall checks are unchanged (a local call with explicit text still needs this PC).
- `director.realDeps`: `directorOf(settings)`; the `director` phase loads the director's Ollama model (residency
  `phases` has a director role), stops a managed KoboldCpp for a director on Ollama, or starts KoboldCpp when it plans
  too (then the writer phase needs no swap). KoboldCpp as director answers in its chat template and is parsed as JSON
  (one retry), because KoboldCpp's documented API has no JSON-schema field.
- `director.context` takes the next roadmap card (`cards` by `order`, skipping one per draft still waiting from the
  same run); the scene-card prompt says to follow it; the draft and the staged file keep `cardId`; `staging.land`
  removes that card, as `pipeline.save` does. A discarded draft leaves its card.
- `overnight.pending` counts only drafts still open.

## Consequences
- With the local writer there is no separate "Auto-write": several chapters are the overnight run (durable, reviewed).
- Directing on a different local model costs a swap before every chapter (two with KoboldCpp writing).
