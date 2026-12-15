# ADR 048: Stat rules: baseline 10, hybrids, chimeras, integration

- Date: 2026-12-15
- Status: Accepted (author, 2026-12-15)

## Context
Races need comparable stats; hybrids and the chimera MC need a rule that is fair and tells a story.

## Decision
- Eight stats, human baseline 10, races add modifiers (`stats.json`, `races.json`).
- Hybrids average race modifiers by share.
- Chimeras: physical stats from the races of the regions that drive them (weights in `stats.cjs`), mental stats from the soul, integration penalty up to 30% scaled by how mixed the body is, gone at integration 1.
- Order: baseline → ancestry → overlays → author adjustments → ledger values.

## Consequences
- A chimera starts weaker and grows into the body: a built-in arc.
- Numbers stay explainable: the breakdown lists every step.
- Weights are a design choice; the author can change them per novel later (setting).
