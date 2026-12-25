# ADR 170: What stands in a galaxy keeps its spot

- Date: 2026-12-25
- Status: accepted (question 5 of the night report; the author said yes). Changes point 4 of ADR 080.

## Context
`galaxy@1` gives 200 spots, and star systems and sectors took them by their place in the list. Removing one, or adding a sector, which stands first in the list, moved the others: other distances, other travel times, another map.

## Decision
1. **The spot is written down** in the place's own file, in `slot`. A kept planet already has its orbit there and a kept town its number, so the format gets no new field and older versions still read the file.
2. **Nothing moves with the update.** A place without a `slot` has the spot of its place in the list, as before. Looking writes nothing. The spots of a galaxy are written down right before a place is added to it or removed from it.
3. A new place takes the first free spot. One that was removed leaves its spot free.
4. Two places on one spot (a file edited by hand) are told apart: the second gets a free one.
5. `spots` in `electron/world/store.cjs` is the one place that knows this; the picture, the maps and the distances ask it.

## Consequences
- Another type or seed for the galaxy still moves everything in it, because the galaxy itself is another one then.
- An older version ignores `slot` in a galaxy and shows the places by the list again. Nothing is lost by that.
