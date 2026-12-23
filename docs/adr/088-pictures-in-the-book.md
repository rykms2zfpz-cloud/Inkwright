# ADR 088: Pictures in the chapters, and the Cover studio's cover in the EPUB

- Date: 2026-12-23
- Status: accepted (Phase 7, books, of `docs/PLAN-OPEN-NOTES.md`)

## Decision
1. `book.json` › `pictures: [{ file, chapter, caption }]`. A picture stands under the title of its chapter, in the EPUB and the PDF. The list follows a rename;
   a deleted chapter takes its pictures out.
2. **The rules for cover art hold here too** (`coverArt`): only pictures in the novel's Art folder, only from models whose license allows selling, and a missing
   file stops the export. Painting them already asks for adults only (minor gate).
3. Pictures go in as JPEG, at most 1600 pixels (EPUB) or 2400 (PDF) on the long side, so a book stays small enough to send.
4. `cover: 'studio'` means the cover of the Cover studio, made fresh at each export.
