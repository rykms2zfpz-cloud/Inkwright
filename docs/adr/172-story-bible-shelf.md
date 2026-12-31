# ADR 172: A private shelf for story bibles, and generic ideas from them for everyone

- Date: 2026-12-30
- Status: accepted (the author, 30 Dec 2026: "Private + generic")

## Context
The author has story bibles made from the books they own, each fact with its chapter and a quote, and wants them in Inkwright to choose from and to be inspired by. The books are by other authors, and this repository is public.

## Decision
1. **Two ways in, kept apart.** The full bibles, with names, are the author's own files on their own PC. Everyone gets only ideas behind them: no names, no plot of a book, no wording (the rule of ADR 049).
2. **The shelf** is on *Reference books*. It reads `story-bible.json` files (strict schema) from a folder picked in main's own dialog and copies them to `<userData>/library/bibles`, one file per series. Adding the folder again updates them. Folders that start with `_` or `.` are left out, as with books.
3. **Only shown.** Nothing in it reaches a prompt, a novel or an export; a test checks that only `main.cjs` uses the module. The author can copy single entries.
4. **The generic ideas** go into the idea library of the story setup (ADR 122) as further lines, and into the question cards (ADR 112), without a source. Only what several series share becomes an idea.

## Consequences
- The bibles, the tools that made them and the names of the books stay out of the repository.
- About 80 bibles with 7,500 entries are read in 50 ms, so there is no index and no database.

## Not done
Putting an entry into a novel's Story Bible with one click. Letting the local model see the shelf.
