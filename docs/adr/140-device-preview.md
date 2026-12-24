# ADR 140: A chapter as phone, e-reader and printed page

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S10)

## Context
Atticus and Vellum show a chapter as it will look on devices and in print, next to the text. Inkwright had a "phone width" switch and a print preview of the
whole book as one long sheet without pages.

## Decision
1. **One picker in the E-book view**: Screen, Phone, E-reader, Printed page.
2. **The pages come from the export itself.** `book.page` uses the same functions and style sheets as the PDF and the EPUB. A unit test compares them.
3. **Pages are columns.** The page is a frame without scripts; the chapter runs through columns as wide and high as the text area of the trim size.
   An app test prints the same chapter as a PDF and compares the number of pages.
4. **Printed page** has the trim size, font and size from the Book page, and the mirrored margins. The first page is shown as a right-hand page.
5. **E-reader** is a 6-inch screen in grey with 10-point text. Its readers choose font and size themselves, so this is an example.
6. **Phone** is 390 × 844 and scrolls, as serials do.

## Consequences
- A chapter that is not in the book can be looked at too. Other files have only Screen and Phone.
- Page numbers count from the start of the chapter; the PDF has none printed.
