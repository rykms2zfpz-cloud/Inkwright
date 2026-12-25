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
8. **A model on this PC gets small parts** (whole paragraphs, about 120 words, with the end of the part before). Tried with two real 12B models on the sample novel: given a whole scene, they left out a third of it, and Inkwright threw two of three revisions away and said there was nothing to change. The model writes between two marks, so what it says about the task never gets into the list. A part that comes back much too short or too long is asked for once more; then it stays as it is.
9. **What was not revised is said.** "Nothing to change" is only said when the model really changed nothing.
10. **Rewritten paragraphs are paired by their words.** Blank lines are the same everywhere, and comparing by them put the wrong paragraphs side by side; leaving one change out could then lose text or double it. Words that are in many paragraphs count little. This holds for the agent and "Rewrite selection" too, as they use the same list.

## Consequences
- A small model rewrites nearly every sentence, whatever it is told. The author then decides paragraph by paragraph.
- A revision that is thrown away is gone. The window asks first.
- "Auto-write" and "Write chapter" with Claude still revise their own new chapter before saving it: nothing of the author's is in it yet.
