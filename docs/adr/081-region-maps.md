# ADR 081: Region maps cut from the planet, and maps imported from Azgaar's generator

- Date: 2026-12-23
- Status: accepted (Builders M16 item 22, step 6.1 part 4 of `docs/PLAN-OPEN-NOTES.md`; the author approved the folder on 22 Dec)

## Context
The globe shows a cell of about 110 km. A story needs coasts, rivers, towns and roads closer than that. Many authors have a map from
Azgaar's Fantasy Map Generator already.

## Decision
1. **`region@1`** cuts a rectangle out of the planet at `at: { lat, lon, km }`: 360 × 240 steps, the planet's heights and climate between its cells,
   finer coasts and hills from the region's seed, its own rivers, and the planet's great rivers in the same places. About 0.1 seconds.
2. **`places@1`** puts up to 34 towns where food, water and harbours are, and joins them by the easiest ways over land. They are ideas, like the planets
   in a star system: **Keep this town** makes one a place, with its number in `slot`. A town the author adds by hand takes the first free spot.
3. A region that is not on a planet (a hell, a floating realm) gets ground of its own.
4. **Import:** the JSON export "Full". The importer follows the export code of that project as of 23 Dec 2026, also reads the older shape, and ignores what it
   doesn't know. Its biomes are matched by name, because a map's author can rename them. Town notes, coats of arms, cultures and religions are left out.
5. An imported map is not generated, so it is stored, as one file at the size of a region: `.margin/inkwright/world/maps/<id>.json` (about 250 KB, the export can have 50 MB).
   Removing the region moves a copy to the backups.

## Consequences
- **Not tested with a file exported by the program itself:** the plan asks for three real exports as fixtures. Downloading other people's maps needs the author's word, so the
  fixtures are built in the tests after the project's own export code. The first real export the author tries is the real test.
- Changing the width keeps the spot, but towns are placed anew; kept towns keep their numbers and may move.
