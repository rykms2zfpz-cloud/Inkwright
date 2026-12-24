# ADR 133: Find text in the whole novel

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S3)

## Context
Ctrl+K found only names of pages, chapters and notes. "Where did she get the glove?" meant opening chapter after chapter.
The report suggested an index (SQLite FTS5) and search by meaning (sqlite-vec).

## Decision
1. **No index.** Reading 200 chapters with a million words and searching them takes about 0.1 s (measured 24 December). An index would be one more file
   to keep true after every save, sync or change in Margin. Nothing is stored, and nothing leaves the PC.
2. **One search box.** From three letters on, the places in the text stand under the names in Ctrl+K: chapters in order, then the notes. Then only eight names are shown.
3. **What the author types is plain text.** Curly quotes, dashes, Markdown marks and one line break in the file make no difference; an empty line does.
   Without the exact words, paragraphs that hold all of them are listed, and the list says so.
4. **It goes to the place itself.** The search says "the nth match in this file"; the editor counts with the same pattern and selects it.
5. **A newer search stops the older one**, and the search pauses every 20 files, so typing stays quick. At most 60 places are listed; all are counted.

## Consequences
- Words with other endings are not found ("glove" finds "gloves", "gloves" does not find "glove").
- Search by meaning would need a small extra model (ask the author first) and then an index.
- Text typed in the last second before searching may not be saved yet, and is then not found.
