# ADR 035: The author can steer a brainstorm round with a direction

- Date: 2026-12-14
- Status: accepted

## Context
"8 more" only says which ideas were passed over. When a whole round goes the wrong way, the author wants to say
where the next ideas should go ("more political, less magic"), not just "not these".

## Decision
- `brainstorm.more` (and `brainstorm.start`) take an optional direction (up to 600 characters). It goes into the
  card prompt of both Claude and the local model as "THE AUTHOR'S DIRECTION … it wins over the premise and the
  decisions", next to the list of rejected premises.
- The decision file keeps it: `directions` maps the round number to its direction, and every card of that round has
  `direction`. Older files without these fields read as before (no migration needed: the fields are optional and
  live under `.margin/inkwright/`).
- The canon labels ("breaks: …") still run afterwards, so a direction can lead away from canon on purpose.

## Consequences
- The direction counts for one round only; the next "8 more" without a direction goes back to the open brief.
