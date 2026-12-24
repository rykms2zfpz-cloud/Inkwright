# ADR 066: Only Inkwright's own page may call the main process

- Date: 2026-12-22
- Status: accepted (step 1.5a of `docs/PLAN-OPEN-NOTES.md`)

## Context
The page runs in a sandbox and reaches files, programs and Claude only through `ipcMain.handle('call')`. That handler
ignored who was asking. The window could also be sent to any local HTML file, which would then have had every function,
and several calls took any path on the PC (open, rename or bin a folder, read a file, set the program to start).

## Decision
`electron/core/windowGuard.cjs`, checked before every call:
1. **Who:** only the main frame of Inkwright's window, while it shows Inkwright's own `index.html` (or the dev server).
   Web views, frames and other pages are refused. The window can no longer navigate to another local file.
2. **Pages:** calls that read or write a page take a Markdown file inside the novel, never `.margin`, also not by the short name
   Windows gives it (`MARGIN~1`).
3. **Novel folders** must have been picked in a dialog, used before (the recent list), or lie directly in the novels folder.
4. **Files outside the novel** must have been picked in a dialog since Inkwright started.
5. **Settings** that name a program or a folder must be picked too; the recent list, the overnight novel and the window
   position are written by the main process only. Blender is such a program too (added 2026-12-24).
   The cover of the book must be picked, be the one the novel already has, or come from the Cover studio; the files of
   a 3D model must be picked (added 2026-12-24).

6. **Permissions of the browser engine** (added 2026-12-24): Electron gives a page the microphone, camera, location and so on unless it is told not to.
   The window may only write to the clipboard (`WINDOW_MAY`), and the browser for reader comments gets nothing.

A refused call has the code `CALL_REFUSED` and a plain sentence. Paths are not logged.

## Consequences
- A new call that takes a path needs a rule in `RULES`, and a dialog must be opened through a `dialog.*` call.
- Two settings can still be typed by hand: the Claude Code program and the ComfyUI folder. They stay free text because
  people paste them. A wrong page would first have to get past rule 1.
