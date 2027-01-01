# ADR 175: Typing stays smooth in long novels

- Date: 2027-01-01
- Status: accepted

## Context
The author's research report of 1 January 2027 names three causes of slowness: the chapter text lives in React state, the style checks run in the main process, and files are written synchronously. Measured on the author's PC, with a chapter of 15 000 words:

- typing p95 9.3 ms, and the Write page of a 500-chapter novel draws 9 521 elements. The budget is 9 000, so the nightly run had been red for days;
- one round of style checks keeps the main process busy for about 75 ms, 40 ms of it because the novel's own names are read from disk twice;
- one save takes about 25 ms. In the running app every second or third one takes 185 to 320 ms: waiting until the disk says a file is safe (`fsync`) is mostly quick, but every few seconds it is not. The copy for a crash (ADR 064), written every 0.3 s while typing, waits the same way and stopped the main process for up to 250 ms.

## Decision
1. **The chapter list is a component of its own** (`ChapterList.jsx`) and is drawn again only when the list changes. The buttons of a row are only there near what is on the screen. All rows stay in the page: a real "virtual" list would take them away from the search, the keyboard, screen readers and "scroll to", and gains little more.
2. **The editor hands the chapter over every 0.3 s while typing, not at every key.** Turning 15 000 words into Markdown, counting them and drawing the page again is then not part of a key press. The page asks for the last words itself (`send`) before it saves, loads, changes the chapter or the view, and the editor sends them when it goes away. So nothing decides on a text that is older than what is on the screen, and the copy for a crash (ADR 064) is as fresh as before. Typing p95 went from 9.3 ms to 4.5 ms.
3. **The style checks run in short parts** (`styleLook.cjs`), with a pause between them in which everything else goes first. One call gives the page all it shows, and the novel's own names are read once instead of twice.
4. **The copy for a crash is written without waiting** (`atomicWriteLater`): the disk is asked as before, but everything else goes on meanwhile. The copy takes its place only when it is safe. An older one never replaces a newer one, and one that is ready after the page was saved is thrown away.

## Not done
- **A thread or a process of its own for the style checks**, as the report advises. It was built and measured: the longest stop was as short, but the second JavaScript engine takes about 25 MB and broke the 400 MB budget. The slowest single part is about 20 ms, so pauses are enough.
- **More for slow PCs.** With the processor slowed to a third, typing p95 is about 15.7 ms. Nearly all of it is the browser's own work with the text; waiting for the 0.3 s hand-over is about 0.2 ms. Leaving out the paragraphs that are off the screen (`content-visibility`) gains 1 to 2 ms and can make scrolling jump; no spell check and no side panel gain nothing.
- **Saving a chapter without waiting** was a step of its own (U10 in the plan, now [ADR 176](176-saving-goes-on-behind.md)). The order of its steps (history first, then the file) is what protects the text (AGENTS.md, rule 1), and it happens in a pause, not while keys are typed.
