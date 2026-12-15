# Export to Story Bible (M14b)

Builders can be used before a Story Bible exists. Pressing **Export to Story Bible** writes what was decided into
`Story Bible.md`, section by section, with a review step. The author's own text always wins (ADR 043 line merge).

## Sections and their sources

| Story Bible section | Filled from | If empty |
| --- | --- | --- |
| `## Premise` | — (author) | To fill + brainstorm |
| `## Characters` | character sheets: name, role, race/ancestry, age, look, key traits and handicaps, power rank, relationships | per character: To fill for backstory, goal, flaw |
| `## Races and peoples` | races used by any sheet or settlement: description, iconic looks, traits, handicaps, lifespan, society | — |
| `## Power system` | the novel's power system: energy, ranks, affinities, rules, costs | To fill: what makes this system yours |
| `## Skills and techniques` | skills a character knows or plans, grouped by character | — |
| `## World rules` | laws in force (universe and plane), with overrides by place | To fill: rules the story depends on |
| `## Cosmology` | cosmology layers and connections | — |
| `## Places` | canon world nodes: hierarchy, description, population, races, energy density | per place: To fill for history |
| `## Factions` | polities and organisations with relations | — |
| `## Timeline` | roadmap events and MC path stops | — |
| `## Themes`, `## Tone`, `## Open questions` | — (author) | To fill + brainstorm |

## Format

- Plain Markdown that Margin reads: headings, short paragraphs, bullet lists, simple tables. No HTML comments, no
  front matter (TipTap and Margin would show or drop them).
- Gap marker: a paragraph that starts with `**To fill:**` and says what is missing, e.g.
  `**To fill:** Mara's backstory before the reincarnation.` The Planner finds gaps by this prefix.
- Each export writes only builder-owned sections. Author-only sections (Premise, Themes, Tone) are created once,
  with their To fill line, and never touched again.

## Merge

1. Render each builder-owned section from current data.
2. Compare with `.margin/inkwright/builder-base/<section>.md` (the last rendering) and with the current file.
3. `merge3(base, author, builder, { lines: true })`: where both changed the same line, the author's line wins and the
   builder's line goes to History.
4. Show the result per section: accept, reject, or accept some lines. Write accepted sections through `Novel.write`.
5. Save the new rendering as the base.

## Gaps checklist (Planner)

- Lists every `**To fill:**` line with its section and a link that opens the Story Bible at that line.
- Shrinks as lines are replaced by the author's text.
- Each item has **Brainstorm**: the 8-card brainstorm (ADR 009/035) with builder data as context (the character's
  sheet for a backstory gap, the place's node for a history gap). Picked cards go through the same review.

## Tests

- New novel with only builder data → export creates the file with every section and the right gaps.
- Author edits a builder line, then data changes the same line → the author's line stays; History has the builder's.
- Author deletes a To fill line and writes text → it no longer appears in the checklist.
- Rename of a character → the section updates the name, author lines elsewhere untouched.
