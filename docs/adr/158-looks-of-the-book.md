# ADR 158: Scene-break sign, drop caps and page ends

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 4; T10)

## Context
Every book had the same look: `* * *` between scenes (or whatever the author typed), no drop caps, and page ends nobody could choose. Vellum and Atticus offer these choices.

## Decision
- `book.json` gets `dropCaps` (off) and `pageEnds` (`'lines'`). `sceneBreak` stays the text it was. A book whose author changes nothing comes out as before.
- **Sign between scenes:** six signs to pick from, or your own. Only characters that are in all seven fonts of the Book page (their character tables were read): `*`, `•`, `◊`, `~`, `—`. The popular `⁂`, `❦` and `◆` are missing in most of them, so they are left to "your own". The afterword uses the chosen sign too.
- **Drop caps:** the export puts the first letter into `<span class="cap">`, three lines high. Amazon's list for Kindle (KF8) says no to `::first-letter` and `::before`, but yes to `float`, so the e-book and the PDF use the same span. A quotation mark in front stays, at half the size. No drop cap when a chapter begins with a box, a table, a number or a scene break.
- **Page ends:** `orphans` and `widows`. "Fewer lonely lines" is 2, as it always was; "even page ends" is 1. Tried with Electron's `printToPDF`: Chromium follows both. It can't stretch the space between lines to have both at once, so the author chooses one.

## Consequences
- The preview, the page view in Write, the EPUB and the PDF all take their text and rules from `book.cjs`, so they agree.
- Some screen readers may read the large letter apart from its word. Drop caps are off unless the author wants them.
- An e-reader with its own style may show the letter differently.
