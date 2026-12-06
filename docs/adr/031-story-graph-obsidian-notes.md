# ADR 031: Story graph and Obsidian notes

- Date: 2026-12-06
- Status: accepted

## Context
The author asked for an Obsidian-like view of everything related to the novel, saved so it can truly be looked at in
Obsidian (its graph view). The knowledge was spread over `setup.json` (Story Bible), `roadmap.json`, the codex,
the chapters and the Art folder, all in `.margin/` where Obsidian never looks (it hides dot folders).

## Decision
- `electron/core/vault.cjs` builds one graph, read only: chapters; Story Bible people (age, look, role, voice,
  personality only); accepted Roadmap entries (a Bible character and its Roadmap entry are one point); the author's
  own codex entries; links from the Roadmap, event → chapter, and chapter → each name it mentions (counted without
  overlaps, so "Mara Venn" is one mention, not also "Mara").
- A new **Story graph** view draws it with `d3-force` (new package, ISC, ~20 kB: a stable force layout). The layout
  runs on its own copies and React gets a snapshot per frame. Reduced motion lays it out once without animation. A
  keyboard-usable list stands next to the picture.
- **Save as Obsidian notes** writes Markdown into a visible `Story Notes/` folder (the author asked for visible notes;
  `.margin/` would be hidden in Obsidian): `Story Notes/<Kind>/<Name>.md` with YAML frontmatter (`type`, `aliases`,
  `tags: inkwright/<kind>`) and `[[path|title]]` links, chapters linked as the chapter files themselves, the
  reference picture embedded, plus an index note named after the book.
- Only the part between `<!-- inkwright:start … -->` and `<!-- inkwright:end -->` is rewritten; the author's text
  below is kept. A file without the markers that Inkwright didn't write is never touched. Notes of things gone from
  the story are deleted only when unchanged since Inkwright wrote them (SHA-256 in
  `.margin/inkwright/vault.json`).
- `Story Notes/` is excluded from chapter-folder detection and from reference material, so seven notes in one folder
  never win "the folder with the most Markdown files" and the AI never reads generated copies of its own data.
- When the novel has no `.obsidian/` yet, a `graph.json` with one colour per kind is written there, so the first
  Obsidian open looks like Inkwright's graph. An existing Obsidian setup is never changed.
- "Keep the notes up to date" (novel setting `storyNotes`) refreshes them when the novel opens.

## Consequences
- Margin sees an extra visible folder of Markdown notes; it does not treat them as chapters either (Margin's chapter
  folder is set in the novel's settings or found the same way).
- Frontmatter is regenerated; the author's own frontmatter keys are not kept (their text below the end line is).
