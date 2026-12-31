# ADR 174: The flexible story setup

- Date: 2026-12-31
- Status: accepted (the author's list of 31 December 2026, steps F1 to F6 in PLAN-OPEN-NOTES.md)

## Context
The story setup (ADR 057, 122) asked for the genre first and led through its pages in one order; a tick meant "before the page you are on". Its suggestions looked at templates only, so a hero who turns into a villain changed nothing on the arcs page.

## Decision

### Start anywhere, in any order (F2)
1. **The first page asks "What do you already have?"** The answer puts its pages first in the order (`begin`, `order` in the Blueprint). Genre and story cards, and the quick start, stay as the short ways.
2. **A tick means answered:** the author changed something there or went on from it (`answered`), and something is on the page. Suggestions nobody looked at show a dot. "Left to the brainstorm" stays as it was.
3. **Continue** goes to the next page that is not dealt with, in the author's order, then to those left out, then to the review. A page left empty with Continue is not asked again.
4. **Pages can be moved** with arrows, by keyboard too. The order holds all pages, also those that do not show, so a page that starts to apply has its place. A page a later library adds comes after its neighbour there.
5. **The genre can wait.** The genre page ranks genres by the tags of what the author kept or wrote and says which cards speak for them. A tag that few genres share counts more. Suggestions of the wizard (`auto`) do not count, or it would only hear itself.
6. **Old setups open unchanged.** The three new fields are optional. Without them the library order holds, and everything with something on it counts as answered.

## Consequences
- `src/setupOrder.js` holds the rules, `src/components/SetupRail.jsx` the list. The rules of which pages apply (`showIf`) stay in the library.
- The quick start still needs a genre: it asks nothing else.
