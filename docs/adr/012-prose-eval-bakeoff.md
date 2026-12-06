# ADR 012: prose-eval harness and voice bake-off

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 4 P2 #11 and #14: a local prose-quality harness (CI gate on prompt-template changes, the bake-off,
per-chapter numbers) and a blind bake-off with local Elo. No telemetry.

## Decision
- `electron/core/proseEval.cjs`: pure text metrics. Slop score per 1,000 words = 0.6 × slop words + 0.25 ×
  "not X, but Y" patterns + 0.15 × slop phrases (the list in `electron/ai/slop.cjs`); repeated-4-gram ratio
  (flagged above 0.08); length ratio; codex violations (known wrong spellings); banned phrases. Gate: average slop
  ≤ 8, rep4 ≤ 0.08, no codex or banned hits.
- `resources/golden-cards.json`: 12 scene cards with fixed seeds, rules and a small codex. `promptFor` builds the
  same beat prompt the director builds.
- `npm run prose-eval` (in CI): every card builds in both chat templates within 16K tokens with the card kept, the
  prompt's own fixed text contains no slop, and the recorded samples in `tools/prose-eval/samples/` pass the gate.
  `--ollama <model>` / `--kobold` writes the golden cards with a local model and saves results (git-ignored).
- Bake-off (`electron/core/bakeoff.cjs`): 2–4 models, 1–3 samples each (2 by default) with the same seeds; one load
  per model; pairs only between different models for the same sample, sides and order random; names hidden until
  every pair is decided. Elo (K 32, start 1000) and runs live in the app profile (`bakeoff/`), because models
  belong to the PC. The winner's catalog preset is applied when the catalog knows the model.
- Write › Style shows the open chapter's metrics ("Prose check").

## Consequences
- The CI gate checks prompts and recorded samples, not live models (CI has no GPU). Recorded samples are short
  references; replace them with real model output from `--save` once models are installed.
- The word lists are Inkwright's own and will need tuning against real output.
