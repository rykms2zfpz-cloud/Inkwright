# ADR 152: Back and Forward, and every name is a door

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 4)

## Context
To look something up, the author leaves the page they are on. Coming back meant finding the place again: Write opened the last chapter instead of the one being written, the Cast showed another sheet, and changes on a sheet that were not saved yet were lost without a word.

## Decision
1. **Back and Forward** in the title bar, with Alt+← and Alt+→ and the side buttons of the mouse. They go through the visited pages like a browser: at most 60, in memory, per novel.
2. **A page comes back as it was left:** the chapter, sheet, place or entry that was open, and how far it was scrolled. Each page says what is open on it (`useSpot` in `src/visits.js`). Scrolling back stops as soon as the author does something.
3. **Write opens the chapter you were on**, also from the menu.
4. **Changes on a sheet that are not saved wait** when the author goes to another page, still marked "not saved".
5. **Names are doors** (`src/components/Door.jsx`): the mouse on a name shows its card, a click opens its page: a character's sheet, a place in the Universe, a chapter in Write, everything else in the Story graph. In a longer text, the names the novel knows become doors by themselves. A door is a step, so Back returns to where it was.

## Consequences
- Every change of page goes through `setView` in `App.jsx`. A page with something to choose on it needs a `useSpot`.
- In focus mode the keys do nothing: there is only the text.
