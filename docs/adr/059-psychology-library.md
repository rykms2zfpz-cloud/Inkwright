# ADR 059: Cast psychology library: real vs fiction, advisory realism checks

- Date: 2026-12-16
- Status: accepted (Part B of docs/HANDOFF-BUILDERS.md; the author asked for profiles for all main characters)

## Context
The author wants every main character to have a profile complete enough to portray them: how they think, speak,
react under stress, love and change. It should use real psychology and fiction-only types (yandere, tsundere …), and
say when a combination would not appear together in reality, without forbidding it.

## Decision
- The library is `resources/templates/psychology.json`, a strict, versioned part of the builder library (ADR 049):
  `templates.loadAll` validates it with `PsychItem` and `crossCheck` checks its references.
- Kinds: `dimension` (0–100 sliders: Big Five, HEXACO honesty-humility, affective and cognitive empathy kept apart,
  and story dimensions), `trait` (research traits, Dark Tetrad), `condition` (clinical, B2), `fiction` (B3),
  `attachment`, `defence`, `stress`.
- `realism` says what an item is: `clinical`, `research-trait`, `folk` or `fiction`. Only fiction types may be
  `fiction`, and they must name real analogues, which must themselves be real.
- Items are written as what a reader would see (behaviour, speech, body), plus inner experience, stress,
  relationships, strengths (every type has some), realistic growth and common misconceptions. Descriptions are
  rough, plain English and never a diagnosis.
- Research items cite a source. Dimensions describe their low and high ends.
- Plausibility checks (`conflicts[].when`) use the Story Setup condition language and evaluator (ADR 057) on psych
  facts only (`psych.*`, `age`, `cause`). They are advisory: the author may keep any combination, and a supernatural
  cause downgrades warnings to info (B3).
- B1 ships part 1 (48 items: 15 dimensions, 16 traits, 4 attachment styles, 9 defences, 4 stress responses).
  Clinical conditions (B2), fiction types and cross-item rules (B3), the Psychology tab (B4) and the profile output
  (B5) follow.
- B2 adds 33 clinical conditions (kind `condition`, realism `clinical`), each with onset, sources and a
  respectful-portrayal note; the AI snippet always says "rough description, not a diagnosis".
- B3 adds 24 fiction types, `psych-rules.json` (cross-item rules plus "cues": phrases in the author's own profile
  text, so a rule can see "cured after one talk"), a loose `psych` block on the character sheet and
  `cast.checkPsych`. A supernatural cause turns every warning into info with "explained by …".
- B4: the Cast view's Psychology tab runs the checks live, **on by default** (author, 17 Dec 2026). Archetype
  presets (`psych-presets.json`) link the wizard's hero and villain types to a starting psychology; applying one never
  overwrites what the author set.
- B5: the profile reaches the writing. The writer gets a portrayal card (≤ 250 tokens) with each present character's
  codex entry; the codex entry gets the full profile as a generated, read-only section; the Story Bible's `characters`
  fields are filled from it only where empty and only when the author asks; "Brainstorm this" works per empty part
  with its own history per character.

## Consequences
- One evaluator serves both the wizard and the cast checks.
- The library is data: it can grow without code changes and is checked on every load.
