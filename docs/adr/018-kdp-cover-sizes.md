# ADR 018: KDP cover sizes and the cover license block

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 6.4–6.6 (M9 "done when": the size calculator matches the KDP examples; the license block works).
KDP help read on 2026-12-06: paperback cover (G201953020), eBook cover (G200645690), print options (G201834180).
No difference from the HANDOFF's numbers. KDP's Cover Creator uses "80 pages" as the spine-text minimum, which is
the same rule as "more than 79 pages".

## Decision
- `electron/core/cover.cjs`:
  - spine = pages × per page (white 0.002252", cream 0.0025", standard color 0.002252", premium color 0.002347");
    width = bleed + back + spine + front + bleed, height = bleed + trim + bleed, bleed 0.125"; pixels at 300 DPI;
  - spine text only above 79 pages, with 0.0625" free on each side of the spine;
  - KDP's trim list, or a custom trim of 4–8.5" × 6–11.69"; page ranges per paper (24–828 white, 24–776 cream,
    72–600 standard color, 24–828 premium color for regular trims; large trims use lower maxima);
  - eBook: 1600 × 2560 px, ratio 1.6, JPEG, under 50 MB.
- `assertCommercial`: covers are commercial use. Art from a non-commercial model, or one whose license is unknown or
  still "check", is refused for KDP export (fail closed). Art without a model (the author's own picture) passes.

## Consequences
- The large-trim maxima are the lower values from KDP's table; if KDP raises them, a book near the limit is refused
  until the table here is updated. The Book view tells the author to compare with KDP's own cover calculator.
