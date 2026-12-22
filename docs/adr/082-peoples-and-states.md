# ADR 082: Peoples, towns, states and realms grow from the races the author picks

- Date: 2026-12-23
- Status: accepted (Builders M16 item 23, step 6.1 part 5 of `docs/PLAN-OPEN-NOTES.md`)

## Context
Planets had land and weather, but nobody on them. The library knows 55 races with the land they like, the forms of rule, and the relations between factions.

## Decision
1. **Nobody lives anywhere until the author picks peoples** for a planet, a star system or a galaxy. The races in the Cast are offered first.
2. **`populate@1`** for planets: each people spreads from one to three homelands, faster over land it likes; the best places far apart become capitals; states
   grow from them until they meet or the land gets too hard; up to 260 towns follow food, water and coasts. Peoples of the sea live and rule in the sea.
   Caves and other land that the climate never makes stand for the mountains or forests around them. About 0.05 seconds.
3. **Relations** are only between states that touch: from ally to at war, warmer or colder by people, by races that are distrusted, and by size (vassals).
4. **`realms@1`** for a galaxy (four to nine realms with their stars) and a star system (one realm, or one for each living world, with outposts).
5. **Nothing generated is stored.** The author's choices are `edits` of the place: `races`, `states` (how many), `history` (another seed), `state.<n>.name`,
   `state.<n>.type`, `relation.<a>.<b>`. Whatever makes other states takes the last three out, and the page asks first.
6. **Region maps** show the planet's towns and borders, and add their own villages. A kept town has the number 1000 and up, so it is the same in every region.
7. Magic as an overlay is the layer **Magic** of the planet's map (ADR 079).

## Consequences
- Changing the planet's water, warmth or plates changes its states, and names given by hand then stand on other states with the same number. The page of the planet
  doesn't ask about this yet.
- The eight story hooks per place that `UNIVERSE-GENERATOR.md` lists under "Populate" belong to M17 item 26 (step 6.2), with canon places.
