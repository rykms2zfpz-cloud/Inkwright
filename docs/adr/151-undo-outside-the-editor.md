# ADR 151: Undo on the pages outside the editor

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 4)

## Context
A card, a wire, an arc or a scene could be deleted with one click. Some places asked first, others did not, and nothing brought it back except a file in the backups. A question before every deletion is clicked away without reading.

## Decision
1. **One mechanism for all pages**, in the main process (`electron/core/undo.cjs`). A table names the calls that can be undone, the files each may touch and the words for the message. Before such a call the files are read; afterwards what changed is kept as one step.
2. **Undo puts files back only while they are exactly as the step left them.** If the author, a task or another program wrote there later, nothing is changed and a message says why. All files of a step go back, or none.
3. **What a task did is one step**, also when it was stopped half way. While it runs there is no undo.
4. **Ctrl+Z belongs to the page you see.** It never takes back a change on another page. While you type in a field it belongs to the text. The editor and the story cards keep their own undo.
5. **A message with an Undo button** follows a deletion, a change of many things or a change by AI. Moving and typing are quiet, but Ctrl+Z reaches them. Only the newest change is offered; typing in one field is one step.
6. **The question before a small deletion is gone** where the button brings it back.

## Consequences
- Steps live in memory only: at most 60 and 40 MB for each novel, gone when Inkwright closes. The format of the novel folder does not change.
- A new page that deletes or moves something needs an entry in the table, its name in `UNDO_PAGES` and `useUndone` to read its data again.
- Chapters are not part of it: deleting one moves it to Reference Material/Deleted, and History keeps every version.

**Added 2026-12-25.** One step is one *field*: the names of the changed fields are part of the word that joins saves. A task that is still running begins anew for a file each time something else changes that file, so its Undo takes back the task only. The question chosen in Revise is kept in memory, not in the file, because a file that changes when one looks at something can't be undone. The Path, "Writers follow this outline" and an idea put on the roadmap are steps too.
