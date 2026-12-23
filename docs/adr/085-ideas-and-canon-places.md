# ADR 085: Ideas for a place, and places that are in the story

- Date: 2026-12-23
- Status: accepted (Builders M17 item 26, step 6.2 of `docs/PLAN-OPEN-NOTES.md`)

## Decision
1. **Inkwright picks, an AI may word.** Eight of the 35 patterns in `hooks.json` are picked by rules (`electron/world/hooks.cjs`): size of the place, what a
   pattern needs, the power system, and not eight of a kind. Each need is true, false or not known; "not known" is shown on the card, only "false" takes
   a pattern out. The same place and round give the same eight.
2. **Claude or a local model** gets the picked patterns with a short description of the place and returns words, never other patterns. Free text of
   the author with sexual wording is left out, as with skills (ADR 075); such answers are dropped.
3. **Only kept ideas are stored**, as `hooks` of the place. One click makes a kept idea an open thread of the roadmap.
4. **"This place is in the story"** makes a codex entry and a page in `Reference Material/World/`. Both follow the place until the author changes them:
   the codex text then stays theirs, and on the page everything below the end line does (the same markers as the Obsidian notes, ADR 031).
   A file or an entry that Inkwright didn't make is never changed. Lines with sexual wording stay out of the pages, because Claude can read them.
5. **Unticking** removes a page the author never wrote in, and leaves the codex entry.
