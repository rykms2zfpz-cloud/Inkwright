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

## Update (M13 item 5): editing the rules in the Cast view
- The Ancestry tab edits hybrids (shares) and chimeras (a body outline: pick a race, click parts; a part nobody
  painted comes from the base body, drawn faded). Turning Chimera on gives the base body only the torso, so the
  sheet stores what the author painted and nothing else; turning it off clears the regions.
- Soul race and integration (0 to 1) sit under the outline. The pure rules live in `src/castRegions.js`.
- The E2E test builds the example from `docs/DATA-MODEL.md` in the UI and checks every number at integration 0 and 1.
- The per-novel stat-rule setting is not built yet: it needs a new file in the novel folder, which waits for the
  author.
