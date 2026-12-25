# ADR 153: Cards on a board are locked

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 4)

## Context
In the Roadmap a drag that began on a card moved the card instead of the picture, and the new place was saved. On a full map there is hardly any empty space to drag, so cards moved without anyone wanting it.

## Decision
- Cards in the Roadmap and points in the Story graph are locked each time the page opens. A drag moves the picture, wherever it begins. Clicking and opening work as before.
- The key E or the lock at the top lets them move, and E locks them again. New wires between cards also need this.
- The plot lines and the maps of the Universe have nothing that moves by dragging, so they need no lock.

## Consequences
- A new board with things to drag uses `useLock` from `src/components/BoardLock.jsx`.
