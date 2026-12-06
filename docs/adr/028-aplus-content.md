# ADR 028: A+ content images and text check

- Date: 2026-12-06
- Status: accepted

## Context
"A+ content images" was on the later-polish list. A+ Content is the extra module area on an Amazon book page, added
by the author in KDP's A+ Content Manager after the book is live. KDP's help, read 2026-12-06 (the older topic ids
GGZE95PMQCQPJGQX and GYZXQ5DXF6QYNKAM return 404 now):
- Overview GHL7P99B7AA543CN: for live titles and pre-orders; per marketplace; review within eight business days.
- Guidelines G4WB7VPPEAREHAAD: JPG/PNG, RGB, "Individual files must remain under 2 MB"; no prices or promotions
  (free, bonus, buy now, add to cart), no time-sensitive words (now, new, latest, yet, on sale, holidays), no boastful
  claims (#1, top-rated), no links, contact details, customer reviews, all-caps strings; spell out numbers under 10;
  images unique to A+ (not the gallery's).
- Create G8EP5W6H9CY7T8GS: "We won't re-size images", 300 DPI, under 200 DPI is "low resolution".
- Examples GCKLH8V7ULLD5EXY: up to five modules; banner (Image & Text Overlay) suggested 1940 × 600 (min 970 × 300),
  Single Left Image suggested 600 × 600, Three Images 600 × 600 (min 300 × 300); "Don't add text to your background
  image". It says 3 MB per file; the Guidelines' 2 MB is stricter and is used.
Sizes for the other modules (header with text, four images, logo, …) are not published, so they are not offered.

## Decision
- `electron/core/aplus.cjs`: the three modules above; `cropRect` takes the module's shape from the picture (focus
  top / middle / bottom), main crops and resizes with `nativeImage` to the exact size, encodes JPEG with falling
  quality until under 2 MB, and writes 300 DPI into the JFIF header (pixels unchanged). The file is measured again
  (size, bytes, DPI) before it is written to `Upload/A+ Content/<title> - <module>[ n].jpg`.
- Pictures come from the novel's Inkwright-made art; the cover license block (ADR 018) applies, because selling the
  book is commercial use. The cover picture gets a reuse warning. Stretching more than 10 % warns "soft", more than
  twice "blurry".
- A text check lists the guideline rules a text breaks, with the words found. These are hints; KDP decides.
- Nothing is uploaded (HANDOFF 0.3: never auto-post).

## Consequences
- Only Inkwright-made pictures (with a sidecar) are offered, like the Cover studio; the author's own pictures need a
  later "add a picture" step.
- The comparison-chart module (series books side by side) could use the series presets (ADR 026) later; KDP gives
  only its minimum size (150 × 300), so it is left out until the size is clear.
