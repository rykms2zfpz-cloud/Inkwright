# ADR 083: Factions of the story, and relationships that change with the chapters

- Date: 2026-12-23
- Status: accepted (Builders M17 item 24, step 6.2 of `docs/PLAN-OPEN-NOTES.md`)

## Context
The story graph (ADR 031) showed who appears where, but not how people stand with each other. Character sheets have typed
relations with a chapter; nothing showed them. Realms and guilds of the story had no place of their own.

## Decision
1. **Factions are one small file**, `.margin/inkwright/factions.json`. A new file, no change to an old one. A file that can't be read is left alone.
2. **A generated state joins the story only when the author adds it.** Its name, form, capital and relations to other states in the story are
   copied then. From that moment it is the author's: another history of the planet doesn't change it.
3. **The story graph shows both.** Sheets and factions become points; one that is on the map under that name already stays one point. Drafts are left out.
4. **Time:** a relation can have `fromChapter` and `untilChapter`. Between the same two, the ones that began last count (`src/relationships.js`).
5. **The lines** differ by colour and by dash, and the list on the right says the same in words.
6. Factions go into section 7 of the Story Bible through the same review as before (ADR 076), and into the Obsidian notes.

## Consequences
- Relations of people stay on their sheets (Cast), so there is one place for each fact.
- Factions don't reach the writer through the codex yet; the Story Bible export carries them.
