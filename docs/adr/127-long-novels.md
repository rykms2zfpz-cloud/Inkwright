# ADR 127: Long novels don't read everything again

- Date: 2026-12-24
- Status: accepted

## Context
Measured in the app on 200 chapters (1M words) with 20 000 history events and a filled authorship record:
the release page's data took 960 ms every time, the novel's overview 50 ms, and 86 ms after each save.
- `provenance.summary` loaded the whole record twice **per chapter**, and the history once per chapter without one.
- Every saved step dropped the history from memory, so the next look read and checked every line again. Each autosave adds a line.
- Every chapter was read and counted for each overview, publishing plan and release page.

## Decision
- **Authorship:** the summary loads the record and the history once. The chapters themselves are still read each time, because what
  is told to KDP depends on them.
- **History:** after a save the new event is added to the list in memory (`foldLast`), only if (1) the log files are still
  exactly as when the list was made, (2) our own file grew by exactly the written line, and (3) the event is newer than all others.
  Otherwise, and after any failed write, the files are read again. A property test compares the list with a fresh read.
- **Counts:** `Novel.facts` keeps title and word counts per chapter until the size or time of its file changes. Only for showing;
  whoever decides something about a text reads the text.

## Consequences
- Release page data 23 ms, overview 13 ms, also after a save. Saving itself is unchanged (about 30 ms, nearly all of it waiting for the disk to
  confirm: that is what protects the text, so it stays).
- The format of the history does not change. The story graph still reads all chapters (about 150 ms).
