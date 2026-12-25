# ADR 154: Each part of a draft says what the writer saw

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 4)

## Context
When a part of a draft forgets something, the first question is whether the writer was told. The Context Inspector (ADR 014) knew, but only for the last 60 calls, in another panel, and with no link to the part being read.

## Decision
- Every version of every part keeps the make-up of its prompt: how many tokens each block took, what was left out, which codex entries and reference passages were in and why. Never the text of the prompt.
- The review shows it as a slim bar over the part. A click opens the same table as in the Context Inspector, in place, at the block that was clicked. The review stays open, so nobody loses their place.
- A draft from an older version shows no bar.
- The Inspector and the review use one component (`src/components/ContextCall.jsx`).

## Consequences
- A draft file grows by about half a kilobyte for each version of a part.
- Reference passages that did not fit are no longer listed as used.
