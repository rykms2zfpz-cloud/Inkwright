# ADR 042: LitRPG stat blocks

- Date: 2026-12-14
- Status: accepted

## Context
HANDOFF Part 3 item 13 asks for stat blocks as semantic editor nodes `statBlock{kind, rows}` with a renderer per
target: Royal Road table ("blue box"), Patreon/AO3 without tables, EPUB `<aside>`, print, and a narrated variant for
an audiobook. Until now System windows were box-drawing lines or plain ``` fences, kept as a monospaced block.

## Decision
- **File format stays Markdown that Margin reads:** a fenced block with info `stat` or `stat-<kind>` (status, skill,
  item, quest, notice). Inside: an optional `[Title]` first line, `Label: value` rows, `---` dividers, free text lines.
  No custom TipTap node: the editor's code block with that language *is* the semantic node, so tiptap-markdown keeps it
  on save without a custom serializer, and Margin shows it as code. CSS draws it as a box.
- `electron/core/statblock.cjs` parses once and renders per target: `aside` (EPUB/print, a table inside `<aside
  role="note">`), `table` (inline styles only, for Royal Road / Scribble Hub), `plain` (bold labels, for Patreon and
  Wattpad), `pre` (AO3), `narrated` (sentences; "+1" → "plus 1", "120/140" → "120 of 140"; dividers silent).
- `md.toHTML` takes `statBlocks`; `publish.format` passes the platform's box mode. Patreon joins Copy for.
- Book export gets **Narration script** (`book.manuscript(n, 'narration')`). The editor toolbar gets ▤ with a template
  per kind (`statblock.template`).
- Old System windows (box lines, fences without `stat`) render as before.

## Consequences
- Stat arithmetic checks (item 9) read the same parsed rows (step 3.2, 22 Dec 2026): `a + b = c`, `a → b (+c)` and `c (a + b)` must add
  up, and the numbers are compared with the ledger of the character in the `Name:` row (else the main character). Skill, item and quest
  blocks are not compared with a character. Experience may start again at a new level. Every other layout is ignored.
- A custom node view with form fields is not needed now; it can come later on the same file format.
