# ADR 008: provenance v1, character spans updated on every save

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 2.3: local-model prose is still AI-generated under Royal Road, KDP and Scribble Hub rules, so Inkwright
tracks who wrote what per span and shows the AI share. Part 12 sketches `ProvenanceSpan { from, to, kind, model }`.

## Decision
- One file `.margin/inkwright/provenance.json` keyed by chapter path (not one file per chapter id: chapters have no
  stable id yet; the key moves with `Novel.movePathEverywhere`, like `mature.json`).
- Spans cover the text exactly once. `Novel.write` calls `provenance.track` after every save: the old and new text
  are diffed as one changed region (common prefix/suffix); the new part is `human`, or `human-edited-ai` when it
  replaced AI text; AI writes are `ai-generated`, or `ai-edited` when they replaced the author's text. Callers can
  pass `{ provenance: { model, kind } }`. An accepted "Rewrite selection" is announced with `provenance.expect` and
  marked on the next save.
- No record, or a length that no longer fits (edited in Margin or by sync): nothing is guessed. The record is rebuilt
  from History's first step (AI if it was a `claude` step, else the author's) and marked `uncertain` ("estimate").
- AI share = (ai-generated + human-edited-ai) / characters; assisted = ai-edited / characters. KDP's Content
  Guidelines (checked 2026-12-06) say AI-generated text stays AI-generated after edits and AI-assisted editing need
  not be disclosed, which is why human-edited AI text counts as "from AI".
- Royal Road and Scribble Hub refused automated reading; their hints follow the HANDOFF wording and tell the author to
  check the current rules.
- A provenance failure never fails a save (the try/catch is documented).

## Consequences
- Multiple separate edits in one save are recorded as one region (fine for autosaves; coarse for big pastes).
- History restores and outside edits are recorded as the author's changes.
