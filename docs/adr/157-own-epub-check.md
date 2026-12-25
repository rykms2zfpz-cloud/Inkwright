# ADR 157: Our own basic check of the e-book

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 4; T3)

## Context
A shop refuses an EPUB with a message few people understand, or a reader finds the empty chapter. The official check, EPUBCheck, is a Java program: the author would have to install Java, and Inkwright does not install programs unasked.

## Decision
- `electron/core/epubCheck.cjs` reads the **saved file**, not the novel. So it also sees mistakes our export makes.
- It checks: the zip and its `mimetype`, `container.xml`, the list of files against the files, the reading order, ids, links and the places they point to, pictures and their descriptions, whether every page is well-formed XML, chapters without text, the table of contents, and title, language and identifier.
- Two kinds of findings. A **mistake** can make a shop or an e-reader refuse the book, or a reader stumble. A **hint** is only worth a look.
- It runs after every EPUB export and shows its result on the Book page. A finding in a chapter is a door to that chapter (ADR 152), and Back returns to the list.
- It only reports. The file is saved before the check begins, and a check that breaks says so instead of failing the export.
- A small strict XML reader of our own, about 40 lines, instead of a new dependency.

## Consequences
- "No mistakes found" does not mean that EPUBCheck finds none: it knows many more rules (CSS, media types, accessibility data). The help says so.
- Something new in the export needs its file in the list of files, or the check complains. The test "an e-book as Inkwright makes it has no mistakes" catches that.
