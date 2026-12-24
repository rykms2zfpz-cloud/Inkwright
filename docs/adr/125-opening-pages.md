# ADR 125: Pages open without a loading placeholder

- Date: 2026-12-24
- Status: accepted

## Context
Measured on the author's PC with the 1M-word novel: the first visit to almost every page took about 310 ms, although loading and
drawing it took a few ms. React keeps a `Suspense` placeholder on screen for 300 ms once it has shown it. The story graph
took 1.9 s, because it was drawn on every step while its points were still finding their places.

## Decision
- `src/lazyPage.js`: the app loads a page first and switches to it when it has arrived (`pageSwitch`). The old page stays until
  then, the last page asked for wins, and a page that can't load is shown anyway, so its error appears as before. The menu and a reload go by the page asked for, not the one still on screen.
- `src/graphLayout.js`: the graph is laid out for up to 100 ms before it is first drawn. A bigger one goes on moving on screen.
  When kinds are switched on or off, the points still move to their new places in view.

## Tried and dropped
Loading all pages ahead while the app is idle was as fast, but took the memory from 393 to 414 MB (budget 400, ADR 024).

## Consequences
- First visit now 20–100 ms (Roadmap 170), story graph 0.6 s. Memory 387 MB, start unchanged.
- A new page goes into `PAGES` in `src/App.jsx`. Lazy parts *inside* a page still show the placeholder for 300 ms (Voice Lab).
