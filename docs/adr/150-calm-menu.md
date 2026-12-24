# ADR 150: A calm menu that can be made one's own

- Date: 2026-12-24
- Status: accepted (from the author's plan for the night of 24 December, section 3)

## Context
The menu showed 14 pages at once. Their signs came from the fonts of Windows: uneven in size and weight, and a few looked like coloured emoji. "Inkwright" stood twice, in the title bar and in the menu.

## Decision
1. **Own icons** in `src/components/Icon.jsx`: drawn lines on a 16 × 16 grid, all 1.3 wide, in the colour of the text. No icon package and no icon font.
2. **Groups fold.** A folded group still shows the page that is open, so the author always sees where they are.
3. **Favourites.** A star beside each page keeps it at the top. It leaves its group, so no page stands twice.
4. **Every page stays in Ctrl+K**, whatever is folded.
5. **The narrow menu** (icons only) shows all pages: there is no room for the names of the groups, so nothing could be unfolded there.
6. **The name of the app stands in the title bar only.**

## Consequences
- Two settings, `menuFolded` and `menuPinned`, for the whole app and not per novel.
- A new page needs an entry in `src/menu.js` and an icon with the same id; `test/menu.test.mjs` checks it.
