# ADR 010: reconciliation at the end ("Check against my rules")

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF 2.2c: brainstorm ideas are made without the rules; conflicts are fixed at the end, with two fixes each and
nothing applied without approval (acceptance scenario 19).

## Decision
- `electron/core/reconcile.cjs`. What is checked: brainstorm entries that "Use this" put into a field and that no
  finished check covered yet (`pending`), or with "Check the whole bible" every text value of the plan.
- Every plan value has a target: `field:<key>` or `list:<list>:<entry>:<field>`. The model gets the targets and must
  aim each fix at one of them; a fix aimed at anything else is dropped (shown as missing, never applied).
- One AI call (Claude, else the local model) returns conflicts with evidence, `fixIdea` (change the new entry a
  little) and `fixRule` (change the old rule, with `knockOn`). The run is stored in
  `.margin/inkwright/reconcile.json`; setup.json is not touched.
- The author picks per conflict: a fix is applied to setup.json and the documents are rewritten as one History step
  ("Rules checked: …"); the planner hears about it through `edited`. "Keep as an exception" stores
  `{about, rule, note}` in `setup.exceptions`, which later checks are told about.
- When every conflict of a run is settled (or a run finds none), its brainstorm entries are no longer pending.
- Write next shows a note while entries are pending. The check is not forced: the author decides.

## Consequences
- Entries the author typed by hand are only checked by "Check the whole bible".
