# ADR 097: Inkwright keeps Studio's files up to date

- Date: 2026-12-23
- Status: accepted (needed by steps 5.1–5.5 of `docs/PLAN-OPEN-NOTES.md`)

## Problem
Studio's Python files had to be copied into the Unreal project by hand after every update, and the installed app did not contain them. A new version of the app
would have talked to an old Studio without a word.

## Decision
1. The installer brings `studio/Content/Python/*.py`. **Open Studio** puts missing and older files into the project before Unreal starts (`electron/studio/files.cjs`).
2. **Nothing of the author's is lost.** Inkwright remembers the files it wrote (SHA-256, in the project's `Saved/`). A file that differs from those is copied to
   `Saved/inkwright-old-files/<time>/` first, and the author is told. Files Inkwright does not know are left alone.
3. **Only into a Studio project:** one that has the bridge file already, or is named `InkwrightStudio.uproject`. Any other Unreal project is never touched.
4. If it fails, Studio still opens, and the author sees why the files are old.

## Known limits
- A Studio opened by hand, not from Inkwright, gets no new files.
- The part models (`Parts/*.fbx`, made with Blender) are not covered.
