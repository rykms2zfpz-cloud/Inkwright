# ADR 055: Character sheets in the novel folder, bridged to the codex and the ledger

- Date: 2026-12-15
- Status: Accepted (Builders M12 PR 3; the author said to start PR 3, which adds this folder)

## Context
The Cast Builder (docs/HANDOFF-BUILDERS.md, M12 item 3) needs a place for character sheets, and the sheets must agree
with what Inkwright already keeps about characters: the codex (lorebook entries in prompts, ADR 014) and the
progression ledger (the numbers the story set, kept by the continuity pass).

## Decision
- **Storage:** one file per character, `.margin/inkwright/cast/<id>.json`, through the novel's JSON store (atomic
  writes, rolling backups). Keyed by id, never by a chapter path, so chapter renames and deletes don't touch it.
  Loose schema (`CharacterSheet`): keys a newer Inkwright wrote survive. Ids are checked before they become a path.
  Unknown races or overlays are refused with a plain sentence. Deleting copies the file to the novel's backups first.
- **Codex bridge (two-way):** saving a sheet links it to a character entry (by `codexId`, `sheetId`, else the same
  name) or makes one. The entry gets `age` and `appearance` (the sheet's description, else race, sex and height) and
  remembers what the bridge wrote (`fromSheet`). When the author changed one of them in the codex since then, the
  codex wins and comes back into the sheet; when the sheet changed too, the clash is returned so the view can show it.
  The entry's own text stays the author's (written only for a new entry). Deleting a sheet keeps the entry, unlinked.
  `sheets.cjs` writes the codex file directly (a test keeps the file name equal to `codex.cjs`), so the module stays
  under the strict type check on its own.
- **Ledger bridge:** the stats at chapter N come from the ledger's current values walked back through the per-chapter
  change lines after N (`+2` changes and `→` sets, matched by the character's name or aliases, stat names like
  "Strength" or "STR"). A value only set after N is unknown at N and not used. "Integration" sets the chimera
  integration (percent or 0…1). These numbers override the computed stats, as ADR 048 says.
- **Stat block:** `cast.resolve` returns the resolved stats, the breakdown and a ```stat-status block (ADR 042).
- **IPC:** `cast.list`, `cast.get`, `cast.save`, `cast.delete`, `cast.resolve(id, chapter)`. The template library is
  read once per run.

## Consequences
- The novel folder gains `.margin/inkwright/cast/`. Margin ignores it, like the rest of `.margin/inkwright/`.
- The minor gate still reads ages from the Story Bible (ADR 005); sheet ages reach the codex now and the gate's
  sources can include them when the Cast view lands.
- No view yet: the Cast view is M13 item 4.

## Update (M13 item 4): the Cast view
- `src/views/Cast.jsx`, lazy-loaded, in the sidebar after Story outline: a character list and the sheet in ten tabs
  (Identity, Ancestry, Body, Look, Anatomy, Stats, Traits & handicaps, Skills, Relations, Notes). Tabs that later
  milestones fill (chimera regions, organs and channels, skills) say so.
- Edits stay in the view until **Save**; the stats are worked out live from the unsaved sheet (`cast.preview`, which
  writes nothing). Each stat's tooltip is its breakdown; **Stats at chapter** (a number and a slider, empty = now)
  feeds the ledger bridge.
- `cast.library` sends the pickers only names and the few fields they show, not the whole library.
- New ids come from the name (`cast.newId`: accents folded, unique in the novel).
- Under 18 the Identity tab states the picture rule (no pictures, posed renders or turntables).
