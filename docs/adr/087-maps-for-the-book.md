# ADR 087: Maps as pages of the book

- Date: 2026-12-23
- Status: accepted (Builders M18 item 30, step 6.3 of `docs/PLAN-OPEN-NOTES.md`)

## Decision
1. **A page is an SVG** (`src/printMap.js`): the ground as a picture, and roads, rivers, towns and names as shapes over it. Names are at least 7 points and never
   lie over each other; what doesn't fit keeps its dot. The PNG is drawn from the SVG at 300 dots per inch.
2. **Sizes** follow the trim sizes of the Book page minus its margins; an e-book page is 1600 × 2560.
3. **Black and white is the default for print**, with a lighter ground, because large dark areas print badly.
4. **In the book:** the PNG is kept in `Art/Maps/`, and `book.json` lists it as `maps: [{ place, file, title }]`. The maps stand before chapter 1 in the EPUB and the
   PDF. The same place replaces its map; two places with one name keep two files. Only pictures in `Art/Maps/` are taken.
5. **A missing map stops the export** with its name, so that no book goes out without it unnoticed.

## Known limits
- The path of the main character is not on these maps: it would give the story away.
- A map doesn't follow later changes of the place. Make it again.
