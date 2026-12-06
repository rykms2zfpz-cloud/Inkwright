# ADR 006: "Claude directs, local writes" drafts a chapter beat by beat

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 0.3, Part 2.1 and Part 4 P0 item 3: Claude plans, the local model writes the prose in beats of
400–700 words in raw mode, within num_ctx 16384, and the app (not Claude) assembles the writer prompt.

## Decision
- New modules next to the old pipeline (which stays for `claude-writes` until it is retired):
  `electron/ai/promptBuilder.cjs` (budget and layout), `electron/core/director.cjs` (the chapter loop),
  `ollama.generate` (POST /api/generate, `raw: true`, `think: false`, streamed; checked against docs.ollama.com).
- **One director call per chapter**, made before any prose exists, so Claude never sees the writer's output. It returns
  scene cards with `cast`, `mature` and 2–4 beats. The director's prompt holds the brief and the chapter log
  summaries, not the previous chapter's prose (that chapter may be explicit).
- **Budget:** the generation budget (2.5 × beat words, 1,500–2,500 tokens) is reserved first; then rules 600, card
  with the next beat 800, codex 1,500, summary 400, exemplars 1,500, recent prose 2,500, filled in that order.
  Layout is stable-first for Ollama's prompt cache; recent prose is cut from the front; its last paragraph is
  pre-filled in the assistant turn. A new scene pre-fills nothing.
- **Templates:** Mistral/Nemo family `[INST]`, others ChatML; a per-model override map wins (the model catalog of M6
  will store it).
- **Rules** come from the brief's POV/tense/spelling lines and the voice description only: never the ban list.
- **Exemplars** come from the active voice profile's sample (the author's own text) until provenance (step 5) can
  pick human-written chapters.
- **Safety:** the minor gate runs before and after every beat of a scene that is not `none`/`violence`; blocked output
  is discarded and the draft fails. Explicit beats are registered with claudeGuard and only go to Ollama on this PC
  with an installed model.
- **Nothing is saved:** `draftChapter` returns the draft for the diff review (step 4).

## Consequences
- The old `writeChapter` path and the new one exist side by side until step 4 wires the new one into the UI.
- Token counts are estimates (3.6 characters per token); the 140-token overhead keeps a margin.
