# ADR 178: Texts come back unchanged, and the Markdown package stays

- Date: 2027-01-01
- Status: accepted

## Context
The Write view turns a file into an editor page and back with `tiptap-markdown`, which is no longer looked after. Step U4 of the plan was to change to TipTap's own `@tiptap/markdown`, but first to collect texts that must come back unchanged.

The collection (`test/fixtures/keepText.mjs`, about 110 texts) and a thousand made-up pages (`test/keepText.test.mjs`) showed something more urgent. **Since the first version, Inkwright could lose letters while saving:**
- When a heading, a quote, a list item or a table cell ended with bold, italic or struck words, its first letters or stars went missing in the file: "The **lamp**" became "e **lamp**", a quote all in italics lost its first star. On the screen all looked well until the page was opened again. Plain paragraphs were not touched. Files that held such lines already were safe as long as they opened in the Markdown view (ADR 043); what was newly written in the Write view was not.
- Enter or a merged cell in a table wrote "[table]" in place of the whole table.
- Smaller ones: a `|` in a table cell moved the columns; `#`, `===` or "1)" after a line break, and a `#` at the end of a heading, were read as Markdown the next time.

The cause of the first is in `tiptap-markdown`: it cuts blanks at places it noted in the finished text, while the library below it, `prosemirror-markdown`, now collects a line first and adds it later. So the places are wrong, and it cuts at the beginning of the line.

## Decision
1. **`prosemirror-markdown` writes the text itself** (`markdownOf` in `src/editorFormat.js`). It handles the blanks correctly and is looked after. `tiptap-markdown` still reads files and says how each kind of block is written.
2. **Words, headings and tables have rules of their own** in the same file, for the signs above. A table cell always becomes one line; a merged cell is followed by empty ones. No word is lost.
3. **The collection decides from now on.** Each text must read the same, look the same when opened again and not change a second time, or the file must open in the Markdown view, as before (ADR 043). The headings that other parts of Inkwright look for ("## 1. Core") must stay to the letter.

## Not done
- **Changing to `@tiptap/markdown`.** It was built in and compared (3.35.4). It had not the fault with the lost letters. But as it comes, it
  - writes `&` as `&amp;`, so "Salt & Sons" changes in the file, and puts a backslash into every name with an underscore;
  - loses the boxes of a to-do list, the kind of line break inside a list, and the backslash of "1984\. That was the year.", which then becomes a list;
  - reads HTML in a file as formatting, where Inkwright shows the file as it is;
  - takes about 4 ms instead of 1.5 ms for 15 000 words.

  Most of this can only be changed in parts of the package that are marked private, so every update could bring it back. When TipTap 4 comes and `tiptap-markdown` no longer works with it, the collection shows within seconds what is still missing. Then only the reading half needs a replacement.

## New packages
- `prosemirror-markdown`: was there already, below `tiptap-markdown`; now used directly.
- `jsdom` (tests only): the editor needs a page to work in, and a thousand texts would take minutes in the real app.
