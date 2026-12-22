# ADR 005: minorGate, the fail-closed minor-protection gate

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 0.3 and Part 4 P0 item 2: explicit (`sexual`) scenes may only be written, kept and exported when every
character is clearly an adult. German §184b/§184c StGB also cover fictional text, and Inkwright exists to publish.
The author chose **explicit-local** as the default for mature scenes (HANDOFF Part 14 #5), so the gate is on the main
path from M4 on.

## Decision
`electron/ai/minorGate.cjs` checks a scene in three layers; each one can block, and there is no override:
1. **Story Bible:** every cast member (the card's cast list, plus every Story Bible character named or aliased in the
   card or the output) needs an age written as a plain whole number ≥ 18 ("24", "24 years old", "Age: 24",
   "24 Jahre alt") and a non-empty appearance without child signals. "about 20", "ageless", "300, looks 15",
   birthdays and unknown names block. The bible comes from `setup.json` (characters, supporting cast, antagonists)
   with aliases from `roadmap.json`.
2. **Words (English + German):** ages under 18 in digits or words, teen terms, school and grade terms, child words,
   under-age terms, de-aging, scanned in the card, the prior text and the output. "Kind" and its forms are matched
   with a capital K only (English "kind"); "Schulter"/"Schuld" are excluded from the school stem; "minor" alone is
   not a signal ("a minor detail"). "Mädchen" is a signal (diminutive). False positives are accepted: the author
   rewords or fixes the bible.
3. **Local helper:** `{minorRisk}` from the local helper model at temperature 0 with a JSON schema; only exactly
   `"none"` passes. A missing helper, an error, a host that is not this PC or a cloud model tag blocks. It runs only
   when layers 1–2 passed, to save a model swap.

A level other than `none`, `violence` or `sexual` blocks. The returned `event` holds stage, layers and codes only;
`record()` keeps the last 200 events in `.margin/inkwright/minor-gate-log.json` (Inkwright-only data, Part 0.3).

## Consequences
- The pipeline must call `check` before generation (card + prior text) and after it (+ output; blocked output is
  thrown away unsaved), and export must call it for every chapter marked `sexual`. Wiring follows in M4.
- An author whose explicit scene mentions a child character (even in passing) gets a block; the message says why.
- The word lists will need care for new false positives; add a test for each change, never loosen without a reason.

## Update 2026-12-22: accepted agent text
Text of the Claude agent now passes the gate before it is written (`textCheck`, called by `agentReview.decide`, also for
"Accept all"). Chapters marked explicit are never shown to the agent, so the mark alone would never start the check: it
also starts when the proposed text has clearly sexual wording (`isSexual`). Then all three layers run, a missing or
failing helper blocks, and there is no override; the change stays in the review. The word list keeps to clear cases, so
that a fight in a chapter with children is not blocked; veiled wording can pass it, and the export check stays.
