# ADR 026: Series branding presets across books

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 6.2: the books of a series should look like a series (same type, same art style, one accent colour
per book) and a series overview should show the covers side by side. In Inkwright one novel folder is one book, so a
series spans several folders. The Cover studio (ADR 019) kept every setting per book only.

## Decision
- **Preset on this PC:** `<profile>/series-presets.json` (atomic write, backups) holds each preset: name, series name,
  title colour, position and size, art style, a palette (one accent per book number) and the list of book folders
  that use it. It lives on the PC because it spans folders.
- **Copy in the novel:** `.margin/inkwright/covers/series.json` holds `{ presetId, number, preset }` without the
  other books' folders. The look travels with the folder (another PC, Margin sync): "Add it to this PC" turns the
  copy into a preset there.
- **Apply:** sets the shared type fields in `cover.json`, the book's accent (`palette[n-1]`, else a default ladder:
  ember, storm blue, moss, violet, gold, crimson, teal, steel), the book number, and the novel's art style. Tagline,
  blurb, art and trim stay per book. The book number is the cover's, else the one the preset remembers, else the
  next free one.
- **Drift:** the cover is compared with its preset; differences are listed in plain words ("title colour", "accent
  colour for Book 2"). "Match the series" applies the preset again; "Use this look for the whole series" updates the
  preset from this cover.
- **Overview:** reads, never writes, each book folder's newest `Upload/Covers/* - eBook cover.jpg` and its
  `book.json` title, and shows them large and at 100 px (Amazon search size). Missing folders are shown as gone and
  can be taken off the list.
- Everything read from the preset file is cleaned (colours `#rrggbb`, position top/bottom, size 100–320 px, known art
  styles), so a damaged or hand-edited file cannot inject CSS into a cover.

## Consequences
- The overview shows exported covers, not live renders: cheap and read-only, but a book must be exported to show up.
- Fonts are still the one shipped pair (Cinzel + EB Garamond); a font-pair choice can join the preset later.
- Deleting a preset leaves each novel's copy, so nothing about a book's cover is lost.
