# Universe Builder: scales, seeds and generators (M16)

## 1. Scales and views

| Scale | Node `scale` | View | Generated from the seed | Stored |
| --- | --- | --- | --- | --- |
| Universe / multiverse | `universe` | diagram of planes and how they connect (@xyflow) | layout | cosmology template, global laws |
| Plane / dimension | `plane` | diagram or its own space view | look | law overrides |
| Galaxy | `galaxy` | point cloud (three.js `Points`, log depth) | star positions, arms, nebulae | named regions, empires, lanes |
| Sector | `sector` | zoomed point cloud | star list | — |
| Star system | `system` | orbit view, schematic or to scale | star type, planets, moons, belts | habitable worlds, stations, gates |
| Body (planet, moon) | `body` | 3D globe with LOD | cells, plates, height, climate, biomes, rivers | continent edits, overlays |
| Region | `region` | 2D map (SVG/canvas) | settlements, roads | politics, races, landmarks |
| Settlement | `settlement` | card + schematic district map | districts, notable people | rulers, guilds, plot places |
| Site | `site` | card | — | dungeon, ruin, temple |

Zooming in opens the child's view; zooming out returns to the parent. Each view uses its own units (light years,
astronomical units, kilometres, metres), so no single 3D space needs to span 10²⁶ metres.

## 2. Determinism

- Every node has `seed` (integer) and `generator` (`planet@1`). Same seed + same generator version = same output,
  on every machine. Use a small seeded PRNG (e.g. mulberry32 or splitmix32) written in the repo; never
  `Math.random`.
- Child seeds derive from the parent: `hash(parent.seed, child.index)`.
- Bump the generator version when output would change; old nodes keep their old version, so saved worlds do not
  shift. Keep old generator versions callable (small, pure functions).
- Edits are stored as `{ path, value }` patches applied after generation (rename a city, move a border, change a
  biome cell). Regenerating keeps edits.

## 3. Planet generator (`planet@1`): done, with a divided icosahedron instead of steps 1–2 and no cache file (ADR 079)

Following Red Blob Games' sphere method:

1. **Points**: N Fibonacci points on the unit sphere with jitter (N = 10 000 for a planet, 40 000 for a hero world).
2. **Mesh**: Delaunay triangulation on the sphere (stereographic projection + Delaunator, or convex hull), dual
   Voronoi cells. Store neighbours per cell.
3. **Plates**: pick P seeds (P = 8–40; fewer = bigger continents), flood-fill cells, random drift vector per plate,
   continental or oceanic.
4. **Elevation**: plate boundaries: converging continental = mountains, converging oceanic = trenches and island
   arcs, diverging = rifts; distance fields from boundaries + 3D simplex noise for detail.
5. **Climate**: temperature from latitude and elevation (and the `seasons` law tilt); moisture from wind bands
   (prevailing winds by latitude), oceans as sources, mountains casting rain shadows.
6. **Biomes**: Whittaker-style lookup on temperature × moisture × elevation → ids in `space.json` `biomes`.
   Magical biomes (ancient forest, crystal fields, mana wastes, floating isles) placed where the energy field is high.
7. **Rivers**: priority-flood from coasts uphill; flow accumulation; rivers where flow exceeds a threshold;
   lakes in pits.
8. **Energy field**: ley lines as great-circle arcs between seeded nodes; density = baseline (law preset) + ley
   proximity + biome magic bonus; levels from `space.json` `energyDensity`.
9. **Output**: typed arrays per cell (elevation, temperature, moisture, biome index, plate, river flow, energy),
   plus the mesh. Cached in `.margin/inkwright/world/cache/` (rebuildable, not canon).

Runs in a Web Worker / worker thread; target < 2 s for 10 000 cells on the author's PC (test with a fixed seed).

## 4. Rendering the globe (done without three.js: a plain canvas, no LOD; see ADR 080)

- three.js with WebGPU renderer, WebGL 2 fallback.
- Far: one icosphere mesh coloured by cell (biome colours from `space.json`), atmosphere rim.
- Near: cube-sphere quadtree LOD tiles with height displacement from the cell data + noise; floating origin when
  close; logarithmic depth buffer.
- Overlays (toggle): political borders, races, energy density heat map, MC path, travel routes.
- Click a region to open its 2D map.

## 5. Populate (`populate@1`): done (ADR 082); step 6, the hooks, comes with M17 item 26

1. **Races**: for each race in the novel's library, score each cell by `habitats` (biome match), climate tolerance
   and the author's sliders; pick homelands; spread by habitability.
2. **Settlements**: place by habitability × river/coast bonus × energy (some races prefer rich zones); tier by local
   population (`population.json` settlement tiers); spacing rules.
3. **Polities**: grow states from capitals (Azgaar-style expansion cost by terrain, culture and distance); type from
   `population.json` polities by race society and size.
4. **Relations**: seeded matrix with tensions near borders and between races with `distrusted`; the author edits.
5. **Organisations**: guilds, churches, sects placed by settlement tier.
6. **Hooks**: Claude reads a compact summary (polities, relations, energy hot spots, the MC's sheet and power system)
   and returns 8 opportunity cards; `hooks.json` supplies the patterns.

At system scale: populate habitable bodies, then system-spanning polities; at galaxy scale: empires over sectors,
frontier zones, gate lanes.

## 6. MC path and travel

- A path is a list of stops `{ node, fromChapter, toChapter, goal, roadmapEventIds }`.
- Travel time = distance / speed of the method (`walk 30 km/day`, `horse 60`, `ship 150`, `flying mount 300`,
  `teleport circle instant`, `star gate instant`, `ship at light speed` …; editable table per novel).
- Check: consecutive stops whose chapter gap is shorter than the travel time (given the story's time per chapter)
  produce a continuity warning in the existing continuity panel.

## 7. Exports

- **Interactive planning map**: one self-contained HTML file (data inlined, no network, no CDN), zoom from universe
  to settlement with the same layers; secrets included (for the author).
- **Printable maps**: SVG and PNG for regions and planets at 6×9, 5×8, A5 and EPUB full page; labels set by the app.

## 8. Tests

- Same seed and version → identical cell arrays (hash compare).
- Generator version bump leaves an old node's output unchanged.
- Edits survive regeneration.
- Biome lookup covers every temperature/moisture/elevation combination.
- Travel check flags an impossible jump in a fixture.
- Azgaar importer reads three real exports (fixtures) and ignores unknown fields. (So far fixtures built after its export code, ADR 081.)
