# ADR 156: Who is where

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 4; T5 of PLAN-OPEN-NOTES)

## Context
Plot lines shows in which chapters a person is named. It does not say in which scene, or whether the person is there or only talked about.

## Decision
- A fourth view of the Roadmap: scenes down; people, places and groups across. A click on a name shows only its scenes.
- Written scenes are filled from their own text, without a model: a name or an alias that begins with a capital letter. `electron/core/whereabouts.cjs`.
- A click sets a square by hand. Only what differs from the text is kept, in `.margin/inkwright/whereabouts.json`. The chapter itself never changes.
- A mark belongs to a scene by how the scene begins. If that changed, the place in the chapter counts, but only while the chapter has as many scenes as before. Otherwise the mark is not shown, rather than put on the wrong scene.
- Planned scenes come from the story outline, and a click changes them there. So there is one truth, and the writer follows it. A planned scene has no field for groups, so those squares can't be clicked.
- `electron/core/storyNames.cjs` now holds the names of the story for Ctrl+K, the doors (ADR 152) and this table.

## Consequences
- Being named is not the same as being there. The squares say which of the two is known: pale for named, dark for set by the author.
- The table does not feed the writer or the checks yet.
