# ADR 168: A revised chapter waits, change by change

- Date: 2026-12-25
- Status: accepted (the author said yes on 25 December); extends ADR 149

## Context
"Revise open chapter" wrote the AI's text straight into the chapter, with History as the only way back. The agent and "Rewrite selection" already let the author take or leave single changes.

## Decision
1. **The revision waits next to the chapter**, in `.margin/inkwright/chapter-revisions.json`, one per chapter. The chapter changes only on "Accept". It survives a restart and follows a renamed chapter.
2. **Every change goes in unless the author leaves it out**, with the same list and keys as everywhere (ADR 149). The choices are kept while Inkwright is open.
3. **The changes are shown against the chapter as it is now.** Where the author wrote meanwhile, the author's words stay and no change is offered there. Nothing is merged behind their back.
4. **The window opens by itself only while the author looks at that chapter and is not typing.** Otherwise a typed "r" would be an answer. Today and the Write panel lead to it.
5. **The same gates as the agent's text** when it is accepted: the chapter must be the one that was shown, the age check runs, and "Only point out" refuses it.
6. **Only words change.** The lines between scenes and blank lines stay as typed, so the list holds no change without a visible reason. An empty scene is not sent to the model.
7. **The record names the model that wrote.** Before, a revision by a local model counted as Claude's.

## Consequences
- A revision that is thrown away is gone. The window asks first.
- "Auto-write" and "Write chapter" with Claude still revise their own new chapter before saving it: nothing of the author's is in it yet.
