# ADR 086: The offline map

- Date: 2026-12-23
- Status: accepted (Builders M18 item 29, step 6.3 of `docs/PLAN-OPEN-NOTES.md`)

## Decision
1. **One HTML file** with the data, the pictures and a small viewer inside. Its own content rule (`default-src 'none'`) forbids every request, and the
   viewer has no address in it. A test checks both, and the size: the viewer stays under 32,000 characters, a small universe under 2.5 MB.
2. **Canvas, not three.js.** The plan named three.js. The map is flat, so it isn't needed, and the file stays about 700 kB smaller.
3. **The window makes the file**, because it already draws these maps (`planetMap.js`, `regionMap.js`). The main process only asks where to save it.
4. **Places are nested** (`src/worldMap.js`): each has a spot and a width measured in the place around it. The camera counts from one place and hands over to
   the next, so a galaxy and a town fit on one map without rounding errors. Sizes are true wherever the maps know them.
5. **What no map knows is said**: such places stand beside the map or at a free spot, and the panel tells so.
6. **Everything is in it**, secrets too. It is the author's tool; the file, the help and the page say so.

## Known limits
- Planets are flat maps, true to scale at the equator; region maps are laid on them unbent, so far north and south they don't fit exactly.
- Ley lines are a law without lines on a map, so only the density of magic is shown. Trade routes are the roads.
- An imported Azgaar map has no spot on a planet, so it stands beside it.
