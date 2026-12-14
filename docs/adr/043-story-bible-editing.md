# ADR 043: Editing the Story Bible without losing anything

- Date: 2026-12-15
- Status: accepted

## Context
The author (2026-12-15): what they wrote in the Story Bible was not what Inkwright showed, and the headings looked odd.
Found:
1. The Write view (TipTap + tiptap-markdown) saves the whole file again after any keystroke. It had no table support,
   so every table (cast, glossary, threads) became one run-together line; a quote with several lines grew a `>` on
   each save because our line-break serializer wrote the quote prefix in the middle of a line.
2. The planning session rewrote `Story Bible.md` (and the Style Guide and Series Planning) from `setup.json` on every
   change, so hand edits were replaced (kept only in History), and the Planner's document link showed that rendering,
   not the file.
3. Headings used the app's small UI heading size inside the editor; quotes in notes looked like System windows;
   planned list items were separated by blank lines.

## Decision
- Tables in the editor (`@tiptap/extension-table`, same version as the rest of TipTap). Line breaks inside a paragraph
  go into the collected inline text, so quotes keep one prefix per line.
- Before the author types, the editor compares the file with what it would write (`src/mdSafe.js`; differences a
  reader can't see — list markers, blank lines, escapes, table spacing, scene-break spelling — don't count). If they
  differ, the file opens in the Markdown view with a note saying why; *Use the Write view anyway* is one click.
- The planning session merges its update into the author's file line by line (`merge3` with `lines`), against its
  own last rendering (`.margin/inkwright/planning-base/`). Where both changed the same line, the author's line wins;
  the planned version is recorded in History. The Planner shows the real file.
- Editor and e-book view: real heading sizes, table borders, tight lists; in notes (not chapters) a quote is a quote.
- Planned list items join the list above them instead of starting a new one.

## Consequences
- Files Margin wrote with constructs TipTap can't hold (HTML, front matter) open as Markdown instead of being changed.
- Direct edits to the Story Bible are not read back into the planning session's own fields; the writing pipeline
  reads the file (see ADR 044).
