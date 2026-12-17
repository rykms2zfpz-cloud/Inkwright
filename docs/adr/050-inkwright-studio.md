# ADR 050: Inkwright Studio: Unreal Engine and MetaHuman for the realistic view

- Date: 2026-12-15 (proposed), 2026-12-17 (spike done)
- Status: Accepted: go, with the changes listed under "Spike results"

## Context
The author wants character-creator realism comparable to modern RPGs, not generated pictures. No browser renderer or
free asset set reaches that; MetaHuman does, and is free under USD 1M revenue.

## Decision
- A separate Unreal Engine project ("Inkwright Studio", UE 5.9 on the author's PC) opens as its own window; the author
  designs and views characters there.
- Inkwright talks to it over the Remote Control API (`http://127.0.0.1:30010`), calling a Python
  BlueprintFunctionLibrary (`InkwrightBridge`) with one JSON string in and out.
- The MetaHuman Creator Python API maps sheet values to body constraints (and later skin, eyes, wardrobe).
- Exports: glTF exporter (.glb), FBX export task, scene-capture stills and turntables (encoded to MP4 by ffmpeg).
- The GPU queue gets a `studio` phase; the writer model and ComfyUI unload first.
- MetaHuman assets and renders never go into the public repo (only scripts and config do; see `studio/`).

## Spike results (HANDOFF-BUILDERS PR 12, 2026-12-17, UE 5.9.0, RTX 3080 Ti 12 GB)
Scripts: `studio/` (project config, `Content/Python/`, `spike/` with one script per day).

| Day | Goal | Result |
| --- | --- | --- |
| 1 | Project with MetaHuman, Python, Editor Scripting, Remote Control, glTF, MRQ | **Pass.** A `.uproject` with those plugins opens; *MetaHuman Creator Core Data* was already installed (6.5 GB). The Remote Control *web app* plugin fails to start and is not needed: dropped. |
| 2 | Sheet → body | **Pass.** Every subsystem call in the draft exists. Real constraint names differ from the placeholders: `Chest`, `Waist`, `Hip`, `Across Shoulder`, `Neck`, `Upper/Lower Arm Length` (no single arm length; split by the template's 34.06/25.43 cm). `Fat`, `Muscularity` and `Masculine/Feminine` are about −2.7…+2.7 with 0 = average, not 0…1; +1.5 on Masculine/Feminine = female (checked by render). Each constraint has its own min/max; values are clamped. 12 of 12 elf values applied. |
| 3 | Bridge over Remote Control | **Pass.** The class lives at `/Game/Python/inkwright_bridge_PY.Default__InkwrightBridge` (not `/Engine/PythonTypes/...`); Studio writes the real path to `Saved/inkwright-bridge.json` at start-up. UE 5.9 refuses remote calls unless allowed: `Config/DefaultRemoteControl.ini` allows only the five bridge functions (`bAllowAnyRemoteFunctionCall=False`); arbitrary Python over HTTP stays refused. `ping` < 1 s, `apply_sheet` 9 s, bad JSON gives a plain error. |
| 4 | Export | **Pass.** Without a rig: `MetaHumanCharacterExportBlueprintLibrary.export_geometry` → body/head/full-body skeletal meshes → `.glb` + `.fbx` in about 1 min; 342-bone skeleton, skin weights, 1.80 m in Blender 5.3. With the cloud rig: `build_meta_human` (2 min, baked textures, a ready Blueprint) and a head with **858 facial shape keys** (Blender sees all). The head `.glb` is 719 MB (morphs uncompressed) vs 37 MB `.fbx`: use FBX for rigged heads, or strip/compress morphs for glTF. |
| 5 | Turntable | **Pass.** Scene capture of the built Blueprint, 180 frames at 1024², 3 min, ffmpeg H.264 → 6 s MP4 of 1.2 MB. Stills front/side/back. No Movie Render Queue level needed for this quality; MRQ stays an option for higher quality. The base clothing layer is on by default (coverage rule holds). |
| 6 | Parts | **Pass (horns).** A Blender-made horn, imported as a static mesh and attached to the `head` bone: during the body range-of-motion animation (in Simulate) the head moved up to 41 cm and the horn kept 12.16–12.17 cm from it. Head bone axes: X = up the neck. The face skeleton has ear bones `FACIAL_L/R_Ear` … `Ear4` for ear parts (not built in the spike). |
| 7 | VRAM | Idle desktop 1.5 GB; Studio with the built elf 2.5 GB; writer only (mistral-nemo 12B, 16k context) 10.8 GB; **both 11.7 of 12.3 GB**, still 100 % on the GPU. The writer runs at **57 tok/s with Studio open vs 102 tok/s alone**; Studio captures take ~50 ms. |

**Decision: go.** Keep the `studio` GPU phase (unload the writer while Studio is open): both fit, but only with
0.6 GB to spare and the writer at half speed, and a heavier scene (hair grooms, Creator viewport) will need more.

### What needs the author's Epic account
Auto-rigging (face rig, shape keys, full build) and high-resolution texture sources run in Epic's cloud. The sign-in
is started from **Create Full Rig** in the MetaHuman Creator window ("please autorig to trigger log-in flow"); the
download button only takes a real mouse click. Without a rig, body shaping, geometry export and the preview still work.

### Changes for the M15 PRs
- `sheet_to_metahuman.py`: the alias table, arm split, scale conversion and clamping from the spike; the race generator
  should emit the real constraint names.
- `build_meta_human` assets must be saved (`save_directory`) or they vanish when the editor closes.
- A rigged character refuses body edits ("rig-pending/rigged: modelling requires deleting the rig"): Studio edits body
  shape first, then rigs; a later body change means remove rig → edit → rig again (cloud).
- Exposure overrides on the scene capture had no visible effect; the default exposure is fine.
- PNGs from `export_render_target` have no extension and padding after the image: pass `-f image2 -c:v png` to ffmpeg.
- Inkwright needs ffmpeg for the MP4 (`ffmpeg-static` as a new dependency, or the copy Studio ships with).

## Consequences
- Large install (UE 5.9 with MetaHuman, tens of GB) and a second tech stack.
- Fantasy parts need custom 3D work (Blender); humanoid races come first.
- MetaHuman assets and renders never go into the public repo.
- Without Unreal, the three.js viewer still works.
