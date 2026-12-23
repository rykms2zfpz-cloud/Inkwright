# ADR 084: The main character's path, with distances from the maps

- Date: 2026-12-23
- Status: accepted (Builders M17 item 25, step 6.2 of `docs/PLAN-OPEN-NOTES.md`)

## Decision
1. **A list of stops** in `.margin/inkwright/path.json`: place, chapters, goal, way of travelling, days in the story, events of the roadmap.
2. **Distances are worked out, never stored** (`electron/world/travel.cjs`): towns on the region's map, regions along the curve of the planet,
   planets by their orbits, star systems by their spots in the galaxy, planes by the ways between them.
3. **What the maps don't say is "unknown"**, with the reason, and never a warning.
4. **Travel times** use one usual speed per way of travelling. They are the app's numbers, not the story's: the author can give the days.
5. **Warnings are hints, and generous**: a trip may be 20% faster than usual; planets count as at their closest. There is a warning only when
   the days given are too few, when no chapter lies between two places more than three days apart, when the way can't get there at all, or when a law
   of the place forbids it (faster than light).

## Consequences
- All planets count as the size of the Earth, as in the region maps (ADR 081).
- Mountains, seas and roads don't change the time yet.
- The path is not drawn on the maps yet; that comes with the interactive map (M18 item 29).
