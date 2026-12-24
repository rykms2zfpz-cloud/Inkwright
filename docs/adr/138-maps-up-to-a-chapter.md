# ADR 138: Maps up to a chapter, and a map for readers

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S8; builds on ADR 084 and 086)

## Context
The path of the main character was a list. The offline map holds everything, secrets too, so it can't be given to readers. Fantasy readers like maps,
and a serial has a new "so far" every week.

## Decision
1. **The path is drawn on the region map**, with a slider "Up to chapter". A stop inside a town counts as the town. A line joins two stops only if they
   follow each other in this region. The offline map gets the same slider. At the end it shows the whole path, also the stops without a chapter.
2. **A map for readers is a file of its own**, made by "Map for readers…". Readers know a place once a chapter up to N names it, or a stop of the path
   with a chapter up to N is there (`electron/world/known.cjs`). In doubt it is left out (a place inside a longer name, or one of two with the same name, waits for the author's tick): names count as they are written, the longest name wins, and
   HTML comments in a chapter don't count.
3. **What goes in is a list, not a filter** (`forReaders` in `src/worldMap.js`): position, size, landscape and rivers, and the name of a known place.
   Notes, ideas, laws, peoples, goals, roads, links, generated towns, ids and later chapters are never copied, nor is anything a later version adds.
   A place around a known one is needed to draw it; it is there as "Region" or "Planet or moon", without its name.
4. **The author sees the list first**, can take places out, and is asked to look through the file. Nothing is uploaded anywhere.

## Consequences
- A place with an ordinary word as its name ("Hope") can be found too early, at the start of a sentence. The list shows the chapter, so it can be taken out.
- A landscape can still show that there is land where nobody has been. That is what a map is for.
