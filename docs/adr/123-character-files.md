# ADR 123: Characters as 3D files

- Date: 2026-12-23
- Status: accepted (step 6.3 of `docs/PLAN-OPEN-NOTES.md`, M18 item 27)

## Problem
A character from Studio could not leave Unreal except as a picture. The first plan (build a MetaHuman, export its geometry) gives a body without skin colour, clothing, hair or fantasy parts,
and needs Epic's cloud rig.

## Decision
1. **What stands on the stage is exported**, with Unreal's glTF exporter, which paints skin, eyes and the clothing on the skin into pictures. So horns, tails, wings and body shapes are in it.
2. **Two gaps of the exporter are closed in Studio** (`character_files.py`): the character is a preview and is skipped unless something that isn't hangs on it, so empty markers do; and strands of
   hair can't be exported, so MetaHuman's own flat strips go along, in the colour Unreal's hair shader works out. Markers and strips are taken away again; nothing is saved in the level.
3. **The app repairs the file** (`files3d.cjs`): it puts the character into the file's scene (Blender showed nothing otherwise), takes out helpers that other programs paint as black patches, and writes the
   moved texture positions into the model, because the `.fbx` and some programs ignore them and the clothing then sits in the wrong place.
   Studio only paints away what a part replaces (legs under a goat's, the head under a bull's, ears under a cat's); the file would still hold it, so Studio says where it cuts and the app takes it out.
4. **The clothing is part of the skin's picture.** Without that picture the file would be an unclothed body, so a file without it is refused, never saved.
5. **Adults only**, like pictures; one character at a time; checked in the app and again in Studio. The first plan allowed clothed files of minors; that is dropped.
6. **`.fbx` is made by Blender from the finished `.glb`**, with the pictures inside. Unreal's own `.fbx` has no pictures, so no clothing. Skeletons inside another skeleton stand for themselves in it.

## Limits
Fur, scales and other skin layers, auras and lashes are not in the file, and the app says so. No facial expressions (they need the face rig) and no animation yet.
A character shown with the author's own model has no file: that model is one.

## Checked with the real programs
Unreal 5.9 and Blender 5.3: a woman with horns, a cat tail, partial scales and long hair; one with a bull's head, wings and goat legs; one with cat ears. About 30 seconds (two minutes the first time), 27 MB. Both files open in Blender with skeleton, skin, clothing and hair in place.
