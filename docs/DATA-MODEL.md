# Builder data model and stat rules

Schemas: `repo/electron/builders/schemas.cjs` (zod 4). Templates use strict objects (a typo is an error); the
author's data uses loose objects (keys from newer versions survive). Every file has `schemaVersion: 1`.

## Character sheet (`.margin/inkwright/cast/<id>.json`)

| Field | Meaning |
| --- | --- |
| `id`, `name`, `aliases`, `codexId`, `role` | identity; `codexId` links to the codex entry |
| `age` | numeric age; the minor gate reads it |
| `sex` | `male`, `female`, `other` (picks the race preset) |
| `ancestry[]` | `{ race, share, regions[] }`; one entry = pure race; several without regions = hybrid; regions = chimera |
| `soul` | optional `{ race }` for chimeras (mental stats); none = human |
| `integration` | 0…1, chimera body/soul integration (the ledger can set it per chapter) |
| `overlays[]` | vampire, soulless vessel, reincarnated … |
| `body` | overrides of the preset: height, weight, build, proportions, `metahuman`, `makehuman` targets |
| `parts[]` | race parts (ears, tails, horns …) |
| `look` | skin, hair, eyes, markings (free form) |
| `outfit` | outfit id; the base layer is always under it |
| `anatomy` | skeleton variant, organs with counts, mana layout and per-channel width/state |
| `statsBase` | the author's adjustments on top of race and overlays |
| `traits[]`, `handicaps[]` | ids from `traits.json` (or the novel's own) |
| `powerSystem`, `rank`, `affinities[]` | power system position |
| `skills[]` | `{ skill, status: known/learning/planned/locked/lost, fromChapter, untilChapter, level, note }` |
| `relations[]` | `{ to, type, strength −5…5, fromChapter }` |

## Power system (`.margin/inkwright/powers/system.json`, ADR 074)

One per novel, made when the author starts it from templates. The fields of a power system template (`energy`, `conduits`,
`ranks`, `affinities`, `rules`, `statLinks`, `growth`, `costs`, …) plus `from[]` (the template ids) and `ladder` (the template
whose ranks it uses). Unknown keys are kept, texts may be empty.

## Own skills (`.margin/inkwright/powers/skills.json`, ADR 075)

`{ schemaVersion, skills[] }`: only the author's own skills and the ready-made ones they changed (same id). The ready-made skills
themselves come from the templates in `system.json`'s `from[]` and are not copied. Sheets name a skill by id.

## Stat resolution order (`stats.resolve`)

1. Baseline 10 in each of STR AGI VIT INT WIS PER CHA MAN.
2. Ancestry: pure race → its modifiers; hybrid → modifiers averaged by share.
3. Chimera instead of 2: physical stats (STR, AGI, VIT, PER, MAN) from the races of the regions that drive them,
   using these weights; mental stats (INT, WIS, CHA) from the soul.

   | Stat | Regions and weights |
   | --- | --- |
   | STR | arms 0.45, torso 0.30, legs 0.25 |
   | AGI | legs 0.45, torso 0.20, arms 0.20, tail 0.15 |
   | VIT | torso 0.35, organs 0.35, blood 0.15, skin 0.15 |
   | PER | eyes 0.40, ears 0.30, head 0.30 |
   | MAN | channels 0.50, organs 0.25, blood 0.25 |

   Regions not assigned come from the ancestry entry with the largest share (the base body).
4. Integration penalty (chimeras): body stats × (1 − 0.3 × mismatch × (1 − integration)), where mismatch is
   0 for one source race and grows with the number of races supplying regions. A fresh four-race body loses about
   19%; at integration 1 nothing.
5. Overlays add their modifiers.
6. The author's adjustments (`statsBase`).
7. Values the story set in a chapter (ledger) replace the result.
8. Clamp at 0, round to one decimal.

`resolve().breakdown` lists every step per stat, for the hover panel in the Cast view.

Example (in `docs/examples/chimera-mc-sheet.json`): homunculus torso/organs/channels, high-elf head, dragonkin
arms and blood, cat-kin legs and tail, reincarnated human soul. At integration 0: STR 9.2, AGI 9.9, VIT 9.1,
INT 11, WIS 11, PER 8.1, CHA 10, MAN 9.7. At integration 1: STR 11.4, AGI 12.2, VIT 11.3, PER 10, MAN 12.
The story starts her weaker than a human and lets her grow into the body.

## Factions (`.margin/inkwright/factions.json`, ADR 083)
`{ schemaVersion, factions: [{ id, name, kind, place?, state?: { place, n }, seat, notes, members: [{ who, role, fromChapter?, untilChapter? }], relations: [{ to, type, strength, fromChapter?, untilChapter? }] }] }`.
`who` is a character sheet, `kind` a polity or organisation of `population.json`, `state` the generated state it began as.

`book.json` › `maps`: `[{ place, file, title }]`, pages before chapter 1, pictures in `Art/Maps/` (ADR 087). `pictures`: `[{ file, chapter, caption }]`; `cover: 'studio'` is the Cover studio's (ADR 088). `sceneBreak`: the sign between scenes; `dropCaps`: true for a large first letter; `pageEnds`: `'lines'` (default) or `'even'` (ADR 158).

`hooks` of a place: the ideas the author kept, `{ hook, title, text, growth, risk, roadmap? }` (ADR 085). A codex entry made from a place has `worldId`
and `fromWorld` (what was last written there); `.margin/inkwright/world-pages.json` lists the pages in `Reference Material/World/` with their hash.

## Path (`.margin/inkwright/path.json`, ADR 084)
`{ schemaVersion, who, stops: [{ id, place, from?, to?, goal, method, days?, events: [roadmap ids] }] }`. Distances and times are worked out, never stored.

## World node (`.margin/inkwright/world/<id>.json`)

`id`, `parent`, `scale`, `name`, `seed`, `generator` (`planet@1`), `template`, `laws[]` (overrides), `edits[]`
(`{ path, value }`), `canon`, `codexId`, `notes`; and since ADR 078 `without[]` (the parent's laws that don't hold here), `params`
(`"seasons.tiltDeg": 40`), `kind` and `inhabitants[]` of a plane, `links[]` (`{ to, via, twoWay }`), `order` among its siblings, `slot`, the
orbit of a kept planet (ADR 080) or the number of a kept town (ADR 081) or the spot in a galaxy (ADR 170), and `at` (`{ lat, lon, km }`), where a region is. `edits[]` of a planet
has the paths `water`, `plates`, `warmth`, `rain` (ADR 079) and, with galaxies
and star systems, `races`, `states`, `history`, `state.<n>.name`, `state.<n>.type`, `relation.<a>.<b>` (ADR 082). An imported map stands in `world/maps/<id>.json` (ADR 081).
See `UNIVERSE-GENERATOR.md`.

## Last export to the Story Bible (`.margin/inkwright/builder-base/story-bible.json`, ADR 076)
`{ schemaVersion, blocks: { "<key>": { section, text } } }`: each block as it was last exported, by key (`powers`, `races`, `skills`,
`character:<id>`). It is only the base of the next merge; without it, existing blocks are filled up by label.
