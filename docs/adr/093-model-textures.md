# ADR 093: A registered model's own textures

- Date: 2026-12-23
- Status: accepted (step 5.1 of `docs/PLAN-OPEN-NOTES.md`; extends ADR 061)

## Problem
A model registered with textures lost its colour: Studio never imported the textures, but stopped painting the model because it had some. It came out grey.

## Decision
1. **Inkwright sorts the files by name** (`electron/studio/textures.cjs`), with the words Blender, Substance, Poly Haven and Character Creator use. One set per
   material. The form says what it recognised before the model is added.
2. **Studio imports the sets** (`asset_textures.py`), builds one material per set and puts it on the slot that shares its name, else on the first set's.
   OpenGL normal maps are turned round for Unreal. Rough, metal and shadow maps are read as numbers, not colours.
3. **The model keeps the character's colours unless its textures are really on it.** The result is written on the imported mesh. A failed import is reported
   and the model is painted as before; the textures are tried again the next time it is shown.

## Known limits
- Pictures inside an `.fbx` are not used; pick them as files. Those inside a `.glb` are, since step 5.3 (picked files win).
- One picture per kind and material: tiled UDIM sets are not supported.
