# ADR 111: Pictures from Studio

- Date: 2026-12-23
- Status: accepted (step 5.7 of `docs/PLAN-OPEN-NOTES.md`, M15 item 18)

## Problem
A character in Studio could only be looked at. Authors want pictures for the bible, for readers and as references for painting.

## Decision
1. **Five views**: front, side, back and face with their own light and a plain wall, and "as it stands", which is the level as the author sees it. A line-up has no side view and no
   face. The level's own lights are only switched off with Unreal's eye icon while the pictures are taken; nothing of the level is saved.
2. **Through the bridge's `export` call**, as a job the app asks about: Unreal needs some frames for light and hair. A new function would have needed a new entry in the
   allow-list of projects that exist already.
3. **Adults only, checked twice.** The app reads the ages of everybody on the stage again from the sheets; the bridge remembers what it was sent. No age means no.
4. **The app saves the files, not Unreal.** Studio writes into a folder of the app's own. The app cuts off what Unreal leaves behind the end of a PNG (leftovers of its memory),
   refuses anything that is not a complete picture, and writes it to `Art/Characters/<name>` or `Art/Cast` with a note of how it was made.
5. **They don't count as AI pictures** (KDP): the note names no model. As a reference for painting, the painted result still counts.

## Licence
Epic's terms since October 2026 allow MetaHuman output to be used with AI, for people who accepted them. The help says so next to "Use as reference".

## Checked with the real program
Unreal 5.9, one woman, a minotaur with fur, horns and hooves, and a line-up of six: five pictures in about ten seconds. Found this way: a grainy wall, a frame far too wide because
Unreal measures fur as wide as the whole line, a black "as it stands" because the level's lights were still off, and the leftovers in the files.
