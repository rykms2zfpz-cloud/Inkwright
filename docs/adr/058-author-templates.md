# ADR 058: The author's own setup templates are shared; decisions stay per novel

- Date: 2026-12-16
- Status: accepted (the author's answer to Q4: "the general templates are shared, but the decisions only per novel")

## Context
The Story Setup Wizard (ADR 057) lets the author customize a System, a power ladder or a universe. Q4 asked whether
an author-made template belongs to one novel or to all of them.

## Decision
- Templates are shared by all novels: `<userData>/story-setup/templates.json`, written through a temporary file. A
  damaged file is moved aside (`templates.json.corrupt-<stamp>`), never deleted.
- What a novel decided stays in that novel's Blueprint (`.margin/inkwright/blueprint.json`); picking a template
  deep-copies its values there (ADR 049), so deleting or changing a template never changes a novel.
- Only cards with editable parts can be templates: System, power ladder, universe. Ids start with `mine.`, entries
  carry `source: "user"` and are validated with the same strict `StoryItem` schema; a library id is refused.
- Saving a template again raises its version. A Blueprint whose picks have a newer version (a re-saved template or a
  library update) shows "Updated since you chose them"; "OK, noted" moves the references, never the values.
- The library hash stays the shipped library's, so templates don't count as a library update.
- IPC `blueprint.templates`, `blueprint.saveTemplate`, `blueprint.deleteTemplate`; `blueprint.library` and every
  other wizard call use the shipped library plus the templates. Cards show a "Mine" badge.
- Home's new-novel form has "Create and set up my story": the novel opens in the Planner with the wizard, and the
  idea waits in a new Blueprint (no planning session until "Start planning").

## Consequences
- Templates follow the author across novels and survive library updates; a novel never changes behind their back.
- No tour step was added (PR 16 makes it optional; ask the author before adding one).
