# ADR 092: Files dropped onto the window

- Date: 2026-12-23
- Status: accepted (Phase 7, Windows, of `docs/PLAN-OPEN-NOTES.md`; HANDOFF 9)

## Decision
1. Word, Markdown and text files become chapters after the last one; EPUB books go to the reference books; one folder opens as a novel. **Inkwright always asks first**,
   with the chapter titles it found.
2. **The page can't name a path.** Dropped files go through their own bridge, which asks Windows for the path of a real dropped file. The calls the page can make still
   refuse paths that weren't picked in a dialog.
3. A manuscript is cut at its top headings, or at lines of their own such as "Chapter 3: The Ledger". Text before the first chapter stays with it.
4. Word files are read without a new package: text, headings, bold, italic, line and scene breaks. Deleted tracked changes stay out. Files over 30 MB are refused.
5. The history step is "Outside", so the words don't count towards the day's goal.

## Known limits
- Bold or italic that comes only from a Word style, pictures, tables' layout, comments and footnotes are lost. The window says so before it adds anything.
