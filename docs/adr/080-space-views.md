# ADR 080: Globe, star system and galaxy are drawn on a plain canvas; orbits are suggestions until the author keeps them

- Date: 2026-12-23
- Status: accepted (Builders M16 item 20 and the globe of item 21, step 6.1 part 3 of `docs/PLAN-OPEN-NOTES.md`)

## Context
The plan names three.js with WebGPU for the globe and the galaxy. The author's graphics card often holds a local model, and the app has no
3D package yet. D12: one star system, shortened distances, with a switch to real ones.

## Decision
1. **No 3D package.** The globe is painted pixel by pixel from the planet's cells: 560 × 560 in about 15 ms on the author's PC, the same
   picture on every machine, and nothing taken from the graphics card. The galaxy is points on the same kind of canvas.
2. **`system@1`** makes 5 to 10 orbits; one is always where water stays liquid. The author's planets take the free orbit that suits their type.
   The rest are ideas and are not stored. **Keep this planet** makes one a place, with its orbit in `slot`.
3. **Shortened or real.** Shortened spaces the orbits by their logarithm and enlarges the planets; real uses true distances and radii.
4. **`galaxy@1`** makes four kinds of galaxies. Star systems and sectors of the author get the first spots, in their order, and keep them (ADR 170).
5. **In and out:** a click in a picture opens the next smaller picture; "↑ Out to …" goes back.
6. Both generators are frozen like `planet@1`, with fingerprints in the tests.

## Consequences
- Coming close to the ground shows the cells. The region maps (item 22) are the closer view, not a finer globe.
- A year from the laws and the year of an orbit can differ. The page shows the orbit's; the laws are the author's word for the story.
- If Studio or the exported map need three.js later, they can use the same generators.
