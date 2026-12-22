# ADR 079: planet@1, a planet from a seed on a divided icosahedron

- Date: 2026-12-23
- Status: accepted (Builders M16 item 21, step 6.1 part 2 of `docs/PLAN-OPEN-NOTES.md`)

## Context
`docs/UNIVERSE-GENERATOR.md` describes a planet made from a seed: plates, heights, climate, rivers, magic and biomes. It names Fibonacci
points and a triangulation library for the cells, and a cache file in the novel.

## Decision
1. **Cells:** an icosahedron with each face divided (64 per edge: 40 962 cells). Neighbours are known from the division, so no package is
   needed and no triangulation can differ between machines. The cells are a little more regular than Fibonacci points; noise hides it.
2. **`planet@1` is frozen.** A test keeps a fingerprint of one planet. A better generator becomes `planet@2` beside it.
3. **Input:** the seed, the type of planet (`space.json`), the laws that hold there (tilt, ley lines, dead zones, magic at all) and four
   settings of the author, kept as `edits` with the paths `water`, `plates`, `warmth` and `rain`.
4. **Nothing generated is stored.** A planet takes about 0.1 to 0.2 seconds in a worker thread; the last four are kept in memory. The cache
   file of the spec is not needed.
5. **The page** shows a flat map with layers and rivers, and what is at a point. A disc world is drawn with the north pole in the middle.
6. Gas giants, stations and world trees have no ground, and the page says so.

## Consequences
- Changing the biomes or their order in `space.json` changes saved planets; new ones go to the end of the list.
- Changing single cells (a border, a biome) comes with the region maps.
