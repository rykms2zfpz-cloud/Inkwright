# ADR 175: Typing stays smooth in long novels

- Date: 2027-01-01
- Status: accepted

## Context
The author's research report of 1 January 2027 names three causes of slowness: the chapter text lives in React state, the style checks run in the main process, and files are written synchronously. Measured on the author's PC, with a chapter of 15 000 words:

- typing p95 9.3 ms, and the Write page of a 500-chapter novel draws 9 521 elements. The budget is 9 000, so the nightly run had been red for days;
- one round of style checks keeps the main process busy for about 75 ms, 40 ms of it because the novel's own names are read from disk twice;
- one save takes about 25 ms, of which 11 ms is waiting for the disk.

## Decision
1. **The chapter list is a component of its own** (`ChapterList.jsx`) and is drawn again only when the list changes. The buttons of a row are only there near what is on the screen. All rows stay in the page: a real "virtual" list would take them away from the search, the keyboard, screen readers and "scroll to", and gains little more.
2. **The editor hands the chapter over every 0.3 s while typing, not at every key.** Turning 15 000 words into Markdown, counting them and drawing the page again is then not part of a key press. The page asks for the last words itself (`send`) before it saves, loads, changes the chapter or the view, and the editor sends them when it goes away. So nothing decides on a text that is older than what is on the screen, and the copy for a crash (ADR 064) is as fresh as before. Typing p95 went from 9.3 ms to 4.5 ms.

## Not done
- **Writing files asynchronously.** It happens once per pause in typing, and the order of the steps (history first, then the file) is what protects the text (AGENTS.md, rule 1). 25 ms is not worth loosening that.
