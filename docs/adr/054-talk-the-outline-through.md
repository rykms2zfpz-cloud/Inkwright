# ADR 054: Talk the outline through

Date: 2026-12-15. Status: accepted.

## Context
The author asked for a chat window to direct the outline of the arcs or the chapters by talking to the AI that works
the outline out, instead of only regenerating with a one-line wish. (ADR numbers 047–053 are taken by the Builders
plan in `docs/HANDOFF-BUILDERS.md`.)

## Decision
- `electron/core/outlineChat.cjs`: one conversation per part of the outline: `story`, `arc:<i>` (the arc summary) and
  `chapters:<i>` (that arc's chapters). Kept in `.margin/inkwright/outline-chat.json` (up to 200 messages a part).
- The AI is the one picked under *Who works it out* (Claude or a local Ollama model), through `llm.complete` with
  purpose `outline` (as the outline itself). Each turn it gets the plan, the Story Bible and Series Planning as canon
  (ADR 046 update), the whole story, the arcs, the part itself and the last 12 messages, fitted to the model's
  context with `fitPrompt`.
- It answers with JSON: `reply`, and a `proposal` only when it proposes a change: a whole story summary, a whole arc,
  or the chapters it changes (only chapters inside that arc are kept).
- Nothing changes until the author presses **Apply this change**. Applying goes through `setStory`, `editArc` and
  `edit`, the same as a hand edit: the parts below are marked as possibly out of date, never overwritten; a chapter's
  check flags are cleared.
- The window floats over the Story outline view (the page makes room for it on wide screens); it runs as a job
  (`outline-chat`), so it can be stopped from the window or the job dock.

## Consequences
- The author can steer one part at a time in their own words, and see the change before it lands.
- A conversation about an arc does not regenerate its chapters by itself; the author redoes or talks through them.
