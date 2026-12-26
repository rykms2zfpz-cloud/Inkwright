# Export to Story Bible (M14b)

Builders can be used before a Story Bible exists. Pressing **Export to Story Bible** writes what was decided into
`Story Bible.md`, section by section, with a review step. The author's own text always wins (ADR 043 line merge).

## Sections and their sources

The numbered headings of `resources/templates/Story Bible — Template.md` stay (the author, 22 Dec 2026; ADR 076). The builders write
`###` blocks inside them.

| Section | Blocks, filled from | If empty (11b) |
| --- | --- | --- |
| `## 1. Series core` | — (author, plan) | To fill + brainstorm |
| `## 2. World rules` | **done:** `### Power system`, `### Races and peoples` (races any sheet uses), `### Skills and techniques` (skills someone has). Later: laws and cosmology (M16) | To fill: what makes this system yours |
| `## 3. Characters — main cast` | **done:** one block per saved sheet: role, age, race, appearance, traits, handicaps, rank and skills, relationships | per character: To fill for goal, need, wound |
| `## 6. Places` | later: canon world nodes (M16) | per place: To fill for history |
| `## 7. Factions & organisations` | the factions of the story (ADR 083), one block each | — |
| `## 8. Timeline` | the main character's path (ADR 084), one line per stop | — |
| the others | — (author, plan) | — |

## Format

- Plain Markdown that Margin reads: headings, short paragraphs, bullet lists, simple tables. No HTML comments, no
  front matter (TipTap and Margin would show or drop them).
- Gap marker (ADR 077): a line that starts with `**To fill:**`, with or without a bullet, and says what is missing, e.g.
  `- **To fill:** Need: what do they really have to learn or get?` The Planner finds gaps by this prefix; no AI prompt gets them as facts.
- Secret and resting marks (ADR 171): a line that starts with `**Secret:**` never reaches a call that writes prose; a heading that
  ends in `(resting since chapter 212)` switches its block off for every AI. `core/canon.cjs` is the only reader for prompts.
- Each export writes only builder-owned sections. Author-only sections (Premise, Themes, Tone) are created once,
  with their To fill line, and never touched again.

## Merge

1. Render each builder-owned section from current data.
2. Compare with `.margin/inkwright/builder-base/story-bible.json` (the last rendering of each block) and with the current file.
3. `merge3(base, author, builder, { lines: true })`: where both changed the same line, the author's line wins and the
   builder's line goes to History.
4. Show the result per section: accept, reject, or accept some lines. Write accepted sections through `Novel.write`.
5. Save the new rendering as the base.

## Gaps checklist (Planner): done (ADR 077)

- Lists every `**To fill:**` line with its section and a link that opens the Story Bible at that line.
- Shrinks as lines are replaced by the author's text.
- Each item has **Brainstorm**: the 8-card brainstorm (ADR 009/035) with builder data as context (the character's
  sheet for a backstory gap, the place's node for a history gap). The author edits the merged entry before it is written.

## Tests

- New novel with only builder data → export creates the file with every section and the right gaps.
- Author edits a builder line, then data changes the same line → the author's line stays; History has the builder's.
- Author deletes a To fill line and writes text → it no longer appears in the checklist.
- Rename of a character → the section updates the name, author lines elsewhere untouched.
