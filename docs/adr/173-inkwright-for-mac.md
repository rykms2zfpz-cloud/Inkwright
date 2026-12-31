# ADR 173: Inkwright for Mac, the Claude edition

- Date: 2026-12-27
- Status: **accepted** (the author, 27 Dec 2026: Inkwright's own code instead of a remodelled Margin; with planning, writing, book and publishing; no local AI and no ComfyUI)

## Context
The author writes on a MacBook and on a Windows PC. Margin, the Mac app, is separate Swift code and falls behind. Both apps open the same novel folder, so a Mac app from Inkwright's code needs no import or export.

## Decision
- **One code base, one switch.** `electron/edition.cjs` reads `inkwrightEdition` from package.json (written by the Mac build) or `INKWRIGHT_EDITION`. `claude` is the Claude edition; anything else is the full app, which does not change.
- **Two layers.** The pages leave out what needs a program or model on the computer (`src/edition.js`), and the main process refuses those calls (`REFUSED`), so a forgotten button can't start or download anything. Settings that point to local programs are fixed (`FIXED`).
- **The safety gates stay.** Explicit chapters never go to Claude. The last layer of the minor check needs a local model; without one it blocks, so such chapters are exported on the PC.
- **The shelf for story bibles** (ADR 172) stays, as a page of its own, *Story bibles*: it is only shown and needs no model (the author, 31 Dec 2026: "i also want the stuff from my books on my macbook"). The bibles are never part of the app.
- **Drafts from the PC** can be reviewed and accepted, but not written again.
- **Mac words and keys.** ⌘ in place of Ctrl; `vite build --mode mac` rewrites "Ctrl+" and "this PC" in the pages, so texts are written once. Help and errors go through the same function while running.
- **Voice profiles.** Margin stores a list in `voice-profiles.json`, Inkwright an object; Inkwright failed on it, also while writing a chapter. Margin's file is now left alone and Inkwright's profiles for such a novel go into `.margin/inkwright/voice-profiles.json`.

## Packaging
electron-builder, Apple silicon, dmg and zip, signed ad hoc. There is no Apple developer account, so the app is not notarized: a downloaded copy has to be allowed once under System Settings › Privacy & Security. For the same reason it does not update itself (Squirrel.Mac needs a real signature).

## Left out
Images (page), passages from reference books, Studio, Blender titles, Voice Lab, Talk, Rehearse, Story so far, search by meaning, overnight runs, Kokoro. Intel Macs.
