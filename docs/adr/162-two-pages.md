# ADR 162: Two pages side by side

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 4)

## Context
A 21:9 monitor has room for two pages, but the app showed one. To compare the outline with the text, the author had to go back and forth.

## Decision
1. **Only in the ultrawide layout.** Each half is then at least about 1,000 pixels wide, and each page uses its normal layout.
2. **The first page is the one the menu, Back and a reload know.** The second is a setting (`beside`), picked at its top. Library, Settings, Help and Reference books can only be the first.
3. **What is clicked stays in view.** What it opens appears on the other side. A page that is open already is used where it is (`src/pane.js`).
4. **A page is never shown twice.** If the menu opens the page that is beside, the two change places.
5. **Both sides stay true.** Every change that can be undone also sends `changed`; the other side then reads its data again. Moving to the other side saves first what is still being typed, so an old copy never overwrites a new one.
6. Ctrl+Z, F1 and the sheet's own undo belong to the side used last. F6 treats the second page as one area.

## Consequences
- The four columns of the Writer's desk need the whole width, so with two pages Write shows its normal three.
- The halves have equal width. A movable border can come later if it is missed.

**Added 2026-12-25.** While the side just left is still being saved, a change that is told counts as made there, so the other side reads again. The Roadmap and Revise read again when a chapter is renamed, and Revise also after a stay in Write. Keys without Ctrl that listen on the whole window (A, B, T, 1–9, Enter) go through `notMine` in `src/keys.js`: never from a text or the chapter, never from the other side.
